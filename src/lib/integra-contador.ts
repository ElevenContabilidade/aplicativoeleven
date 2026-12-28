import https from "node:https";

// Integração com a API "Integra Contador" do SERPRO — gera documentos de
// arrecadação (DARF via DCTFWeb, DAS via PGDAS-D) OFICIAIS e já recalculados
// junto à Receita Federal, em nome da Eleven (contratante/autorPedidoDados),
// pedindo dados do CNPJ do cliente (contribuinte) — exige que o cliente já
// tenha concedido procuração eletrônica no e-CAC pro CNPJ da Eleven.
//
// Só roda no servidor: usa o certificado digital e-CNPJ (e-CNPJ A1) e as
// chaves de acesso da Eleven, lidos de variáveis de ambiente — nunca
// expostos ao navegador. Ver API Reference oficial:
// https://apicenter.estaleiro.serpro.gov.br/documentacao/api-integra-contador/

const AUTH_URL = "https://autenticacao.sapi.serpro.gov.br/authenticate";
const GATEWAY_BASE_URL = "https://gateway.apiserpro.serpro.gov.br/integra-contador/v1";

export type TipoChamadaIntegraContador = "Apoiar" | "Consultar" | "Declarar" | "Emitir" | "Monitorar";

interface Identificacao {
  numero: string; // CNPJ/CPF só com dígitos
  tipo: 1 | 2; // 1 = CPF, 2 = CNPJ
}

interface PedidoDados {
  idSistema: string;
  idServico: string;
  versaoSistema: string;
  dados: string; // JSON do payload específico do serviço, como string
}

interface DadosEntrada {
  contratante: Identificacao;
  autorPedidoDados: Identificacao;
  contribuinte: Identificacao;
  pedidoDados: PedidoDados;
}

interface RespostaIntegraContador {
  status: number;
  dados: string;
  mensagens?: { codigo: string; texto: string }[];
}

interface TokenCache {
  accessToken: string;
  jwtToken: string;
  expiraEm: number; // epoch ms
}

let tokenCache: TokenCache | null = null;

function lerConfiguracao() {
  const pfxBase64 = process.env.INTEGRA_CONTADOR_CERT_PFX_BASE64;
  const passphrase = process.env.INTEGRA_CONTADOR_CERT_PASSWORD;
  const consumerKey = process.env.INTEGRA_CONTADOR_CONSUMER_KEY;
  const consumerSecret = process.env.INTEGRA_CONTADOR_CONSUMER_SECRET;
  const cnpjContratante = process.env.INTEGRA_CONTADOR_CONTRATANTE_CNPJ;
  if (!pfxBase64 || !passphrase || !consumerKey || !consumerSecret || !cnpjContratante) {
    throw new Error(
      "Integração com o Integra Contador não configurada — faltam variáveis de ambiente " +
        "(INTEGRA_CONTADOR_CERT_PFX_BASE64, INTEGRA_CONTADOR_CERT_PASSWORD, INTEGRA_CONTADOR_CONSUMER_KEY, " +
        "INTEGRA_CONTADOR_CONSUMER_SECRET, INTEGRA_CONTADOR_CONTRATANTE_CNPJ)."
    );
  }
  return { pfxBase64, passphrase, consumerKey, consumerSecret, cnpjContratante };
}

function criarAgenteHttps(pfxBase64: string, passphrase: string): https.Agent {
  return new https.Agent({ pfx: Buffer.from(pfxBase64, "base64"), passphrase });
}

/** POST via `https.request` nativo — precisa do `https.Agent` com o
 * certificado (mTLS) pra autenticar no SERPRO, o que o `fetch` padrão do
 * Node não permite configurar. */
function postHttps(options: { url: string; headers: Record<string, string>; body: string; agent: https.Agent }): Promise<{
  status: number;
  body: string;
}> {
  return new Promise((resolve, reject) => {
    const url = new URL(options.url);
    const req = https.request(
      {
        hostname: url.hostname,
        path: `${url.pathname}${url.search}`,
        method: "POST",
        headers: { ...options.headers, "Content-Length": Buffer.byteLength(options.body) },
        agent: options.agent,
      },
      (res) => {
        let data = "";
        res.on("data", (chunk) => {
          data += chunk;
        });
        res.on("end", () => resolve({ status: res.statusCode ?? 0, body: data }));
      }
    );
    req.on("error", reject);
    req.write(options.body);
    req.end();
  });
}

async function autenticar(): Promise<TokenCache> {
  if (tokenCache && tokenCache.expiraEm > Date.now() + 5_000) return tokenCache;

  const { pfxBase64, passphrase, consumerKey, consumerSecret } = lerConfiguracao();
  const agent = criarAgenteHttps(pfxBase64, passphrase);
  const basic = Buffer.from(`${consumerKey}:${consumerSecret}`).toString("base64");

  const { status, body } = await postHttps({
    url: AUTH_URL,
    agent,
    headers: {
      Authorization: `Basic ${basic}`,
      "role-type": "TERCEIROS",
      "content-type": "application/x-www-form-urlencoded",
    },
    body: "grant_type=client_credentials",
  });

  if (status !== 200) throw new Error(`Falha ao autenticar no Integra Contador (status ${status}): ${body.slice(0, 300)}`);

  const json = JSON.parse(body) as { access_token: string; jwt_token: string; expires_in: number };
  tokenCache = {
    accessToken: json.access_token,
    jwtToken: json.jwt_token,
    expiraEm: Date.now() + json.expires_in * 1000,
  };
  return tokenCache;
}

/** Chama um serviço do Integra Contador (ex: Emitir > GERARGUIA31). */
async function chamarServicoIntegraContador(params: {
  tipoChamada: TipoChamadaIntegraContador;
  cnpjContribuinte: string;
  idSistema: string;
  idServico: string;
  versaoSistema?: string;
  dados: Record<string, unknown>;
}): Promise<RespostaIntegraContador> {
  const { pfxBase64, passphrase, cnpjContratante } = lerConfiguracao();
  const { accessToken, jwtToken } = await autenticar();
  const agent = criarAgenteHttps(pfxBase64, passphrase);

  const corpo: DadosEntrada = {
    contratante: { numero: cnpjContratante, tipo: 2 },
    autorPedidoDados: { numero: cnpjContratante, tipo: 2 },
    contribuinte: { numero: params.cnpjContribuinte, tipo: 2 },
    pedidoDados: {
      idSistema: params.idSistema,
      idServico: params.idServico,
      versaoSistema: params.versaoSistema ?? "1.0",
      dados: JSON.stringify(params.dados),
    },
  };

  const { status, body } = await postHttps({
    url: `${GATEWAY_BASE_URL}/${params.tipoChamada}`,
    agent,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      jwt_token: jwtToken,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(corpo),
  });

  if (status !== 200) {
    throw new Error(`Integra Contador recusou o pedido (status ${status}) — ${body.slice(0, 500)}`);
  }

  return JSON.parse(body) as RespostaIntegraContador;
}

export const CATEGORIAS_DCTFWEB = [
  "GERAL_MENSAL",
  "GERAL_13o_SALARIO",
  "PF_MENSAL",
  "PF_13o_SALARIO",
  "ESPETACULO_DESPORTIVO",
  "AFERICAO",
  "RECLAMATORIA_TRABALHISTA",
] as const;
export type CategoriaDctfWeb = (typeof CATEGORIAS_DCTFWEB)[number];

/** Gera/recalcula o DARF de uma declaração DCTFWeb já transmitida (serviço
 * GERARGUIA31) — devolve o PDF (base64) já com a multa/juros atualizados pra
 * data de pagamento informada (ou vigente, se omitida). Cobre DARF de folha
 * de pagamento/13º salário; NÃO cobre DAS do Simples Nacional nem GPS. */
export async function gerarGuiaDctfWeb(params: {
  cnpjContribuinte: string;
  categoria: CategoriaDctfWeb;
  anoPA: string;
  mesPA?: string;
  dataAcolhimentoProposta?: string; // "AAAAMMDD"
}): Promise<{ pdfBase64: string }> {
  const resposta = await chamarServicoIntegraContador({
    tipoChamada: "Emitir",
    cnpjContribuinte: params.cnpjContribuinte,
    idSistema: "DCTFWEB",
    idServico: "GERARGUIA31",
    dados: {
      categoria: params.categoria,
      anoPA: params.anoPA,
      ...(params.mesPA ? { mesPA: params.mesPA } : {}),
      ...(params.dataAcolhimentoProposta ? { DataAcolhimentoProposta: params.dataAcolhimentoProposta } : {}),
    },
  });

  const dados = JSON.parse(resposta.dados) as { PDFByteArrayBase64?: string };
  if (!dados.PDFByteArrayBase64) throw new Error("O Integra Contador não devolveu o PDF da guia.");
  return { pdfBase64: dados.PDFByteArrayBase64 };
}

/** Gera/recalcula o DAS de uma declaração PGDAS-D já transmitida (serviço
 * GERARDAS12) — devolve o(s) PDF(s) (base64) já com a multa/juros
 * atualizados pra data de consolidação informada (ou vigente, se omitida).
 * Pode devolver mais de um DAS pro mesmo período (ex: parcelas). */
export async function gerarDasSimplesNacional(params: {
  cnpjContribuinte: string;
  periodoApuracao: string; // "AAAAMM"
  dataConsolidacao?: string; // "AAAAMMDD", precisa ser data futura
}): Promise<{ pdfBase64: string; valores: { principal: number; multa: number; juros: number; total: number } }[]> {
  const resposta = await chamarServicoIntegraContador({
    tipoChamada: "Emitir",
    cnpjContribuinte: params.cnpjContribuinte,
    idSistema: "PGDASD",
    idServico: "GERARDAS12",
    dados: {
      periodoApuracao: params.periodoApuracao,
      ...(params.dataConsolidacao ? { dataConsolidacao: params.dataConsolidacao } : {}),
    },
  });

  const lista = JSON.parse(resposta.dados) as {
    pdf: string;
    detalhamento: { valores: { principal: number; multa: number; juros: number; total: number } };
  }[];
  return lista.map((item) => ({ pdfBase64: item.pdf, valores: item.detalhamento.valores }));
}
