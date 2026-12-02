/* =====================================================================
   MESTRE ESPETINHO — aplicativo (caixa, atendente e churrasqueira)
   Não precisa de computador ligado: os dados ficam na nuvem (Firebase)
   e cada celular continua funcionando sem internet.
   ===================================================================== */
import { abrirBanco, INC, DEL } from "./banco.js";

const VERSAO = "2.5";
const M = window.MESTRE || {};
const PAGAMENTOS = ["Dinheiro", "Pix", "Débito", "Crédito"];
const PONTOS = ["Mal passado", "Ao ponto", "Bem passado"];
const DIA = 86400000;
const brl = v => (v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const dataISO = (d = new Date()) => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
const hoje = () => dataISO();
// TURNOS: a noite vai até VIRADA horas da madrugada e conta no caixa do dia em que começou
const VIRADA = 5;
const diaCaixa = (t = Date.now()) => dataISO(new Date(t - VIRADA * 3600000));
const inicioNoite = () => { const v = parseInt((S.loja && S.loja.config && S.loja.config.inicioNoite)); return v >= 6 && v <= 23 ? v : 17 };
const turnoDe = r => { const h = new Date(r.fechadaEm).getHours(); return h >= inicioNoite() || h < VIRADA ? "noite" : "dia" };
const TURNO_NOME = { todos: "Dia inteiro", dia: "Turno do dia", noite: "Turno da noite" };
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const hora = t => new Date(t).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
const dataBR = iso => iso ? iso.split("-").reverse().join("/") : "";
const minutos = t => { const m = Math.max(0, Math.round((Date.now() - t) / 60000)); return m < 60 ? m + " min" : Math.floor(m / 60) + "h" + String(m % 60).padStart(2, "0") };
const kgTxt = q => (q || 0).toLocaleString("pt-BR", { minimumFractionDigits: 3, maximumFractionDigits: 3 }) + " kg";
const gTxt = q => Math.round((q || 0) * 1000).toLocaleString("pt-BR") + " g";
const qtdTxt = (q, un) => un === "kg" ? kgTxt(q) : (Math.round(q * 100) / 100).toLocaleString("pt-BR") + " un";
const arred = (v, c = 3) => Math.round(v * 10 ** c) / 10 ** c;
const totalItem = i => Math.round(i.preco * i.qtd * 100) / 100;
const nomeTipo = t => t === "mesa" ? "Mesa" : "Balcão";
const pendente = i => i.ch ? Math.max(0, i.qtd - (i.feitos || 0)) : 0;
const pendenteCoz = i => i.kz ? Math.max(0, i.qtd - (i.kf || 0)) : 0;
const num = v => parseFloat(String(v ?? "").replace(",", "."));
const guardar = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v) } catch (e) { } };
const lerLocal = k => { try { return localStorage.getItem(k) } catch (e) { return null } };

const CARDAPIO_INICIAL = [
  // ── Espetos (vão pra brasa, controlam estoque) ──
  ["e01", "Carne (colchão mole)",      12, "Espetos", 1, 1, 20],
  ["e02", "Frango com bacon",           12, "Espetos", 1, 1, 20],
  ["e03", "Linguiça",                   12, "Espetos", 1, 1, 20],
  ["e04", "Kafta",                      12, "Espetos", 1, 1, 15],
  ["e05", "Coração",                    12, "Espetos", 1, 1, 15],
  ["e06", "Picanha montada",            15, "Espetos", 1, 1, 10],
  ["e07", "Asinha de frango",           12, "Espetos", 1, 1, 15],
  ["e08", "Cupim",                      15, "Espetos", 1, 1, 10],
  ["e09", "Carne de sol",               15, "Espetos", 1, 1, 10],
  ["e10", "Coração com bacon",          15, "Espetos", 1, 1, 10],
  ["e11", "Linguiça mista apimentada",  12, "Espetos", 1, 1, 15],
  ["e12", "Filé com bacon",             15, "Espetos", 1, 1, 10],
  ["e13", "Contra filé",                15, "Espetos", 1, 1, 10],
  ["e14", "Romeu e Julieta",            12, "Espetos", 1, 1, 10],
  ["e15", "Queijo coalho",               7, "Espetos", 1, 1, 15],
  ["e16", "Queijo provolone",           12, "Espetos", 1, 1, 10],
  ["e17", "Língua",                      6, "Espetos", 1, 1, 10],
  // ── Jantinhas ──
  ["j01", "Jantinha completa c/ espeto de 12", 27, "Jantinhas", 0, 0, 0, 1],
  ["j02", "Jantinha completa c/ espeto de 15", 30, "Jantinhas", 0, 0, 0, 1],
  // ── Porções ──
  ["p01", "Arroz porção grande",            15, "Porções", 0, 0, 0, 1],
  ["p02", "Arroz porção pequena",           10, "Porções", 0, 0, 0, 1],
  ["p03", "Feijão tropeiro porção grande",  25, "Porções", 0, 0, 0, 1],
  ["p04", "Feijão tropeiro porção pequena", 15, "Porções", 0, 0, 0, 1],
  ["p05", "Mandioca copo 350 ml",            5, "Porções", 0, 0, 0, 1],
  // ── Bebidas (controlam estoque, não vão pra brasa) ──
  ["b01", "Guaraná",                5,    "Bebidas", 0, 1, 12],
  ["b02", "Coca-Cola 2 litros",    14,    "Bebidas", 0, 1, 6],
  ["b03", "Coca-Cola 600 ml",       7,    "Bebidas", 0, 1, 24],
  ["b04", "Coca-Cola lata",         9,    "Bebidas", 0, 1, 24],
  ["b05", "Antártica lata",         4,    "Bebidas", 0, 1, 24],
  ["b06", "Brahma lata",            4,    "Bebidas", 0, 1, 24],
  ["b07", "Água s/ gás",            2,    "Bebidas", 0, 1, 24],
  ["b08", "Água c/ gás",            3,    "Bebidas", 0, 1, 24],
  ["b09", "Heineken 250 ml shot",   6.50, "Bebidas", 0, 1, 12],
  ["b10", "Heineken 330 ml",        7.50, "Bebidas", 0, 1, 12],
  ["b11", "Heineken 600 ml",       15,    "Bebidas", 0, 1, 12],
  ["b12", "Original 600 ml",       13,    "Bebidas", 0, 1, 12],
].map(([id, nome, preco, cat, churras, controla, minimo, coz]) => ({ id, nome, preco, unidade: "un", cat, churras: !!churras, coz: !!coz, controla: !!controla, minimo }));
const SAB12 = "Carne (colchão mole); Frango com bacon; Linguiça; Kafta; Coração; Asinha de frango; Linguiça mista apimentada; Romeu e Julieta; Queijo provolone";
const SAB15 = "Picanha montada; Cupim; Carne de sol; Coração com bacon; Filé com bacon; Contra filé";
for (const p of CARDAPIO_INICIAL) { if (p.id === "j01") p.sabores = SAB12; if (p.id === "j02") p.sabores = SAB15 }
const ESTOQUE_INICIAL = {}; // loja nova começa com estoque zerado

let banco = null;
const S = {
  usuario: null, loja: null, lojaPronta: false, abertas: {}, estoque: {}, logo: null, fechadas: [], fechadasHoje: [], movs: [],
  papel: lerLocal("me_papel") || "", caixaLiberado: false,
  view: "mesas", dia: diaCaixa(), turno: "todos", open: null, cat: "Todas", q: "", closing: null, confirmCancel: false,
  draft: null, aj: null, peso: null, estForm: null, ultimo: null, err: "", online: navigator.onLine, pendente: false,
  ponto: "", obs: "", editObs: null, obsEditVal: undefined,
  login: { modo: "entrar", email: "", senha: "", senha2: "", erro: "", ok: "", ocupado: false },
  pin: { v: "", v2: "", etapa: 1, erro: "" },
};
const desligar = { loja: null, abertas: null, estoque: null, logo: null, fechadas: null, hoje: null };

const modo = () => S.papel === "caixa" ? "" : S.papel === "churrasqueira" ? "churrasqueira" : S.papel === "cozinha" ? "cozinha" : "garcom";
const ehCaixa = () => S.papel === "caixa" && S.caixaLiberado;
const GARCOM = () => !ehCaixa();
const CHURRAS = () => S.papel === "churrasqueira";
const COZ = () => S.papel === "cozinha";
const APARELHO = (() => { let d = lerLocal("me_aparelho"); if (!d) { d = Math.random().toString(36).slice(2, 10); guardar("me_aparelho", d) } return d })();
S.avisos = []; let prontosVistos = null;

function toast(msg) { const t = document.getElementById("toast"); t.textContent = msg; t.hidden = false; clearTimeout(toast._t); toast._t = setTimeout(() => t.hidden = true, 2800) }
const cfg = () => (S.loja && S.loja.config) || { nome: "", numMesas: 20, numFichas: 20, taxaServico: 0, produtos: [] };
const prod = pid => (cfg().produtos || []).find(p => p.id === pid);
function itensDe(c) { return Object.entries((c && c.itens) || {}).filter(([, i]) => i && i.qtd > 0).map(([id, i]) => ({ id, ...i })).sort((a, b) => a.t - b.t) }
function totalDe(c) { return itensDe(c).reduce((s, i) => s + totalItem(i), 0) }
function situacao(p) {
  if (!p.controla) return { cls: "off", txt: "Sem controle" };
  const q = S.estoque[p.id] || 0;
  if (q <= 0) return { cls: "zero", txt: "Zerado" };
  if (q <= (p.minimo || 0)) return { cls: "baixo", txt: "Acabando" };
  return { cls: "ok", txt: "Em dia" };
}
function vendidoHoje() {
  const v = {};
  for (const r of S.fechadasHoje) for (const i of r.itens || []) v[i.pid] = arred((v[i.pid] || 0) + i.qtd);
  return v;
}

/* ---------- licença ---------- */
function licenca() {
  const l = (S.loja && S.loja.licenca) || {};
  const fim = +l.fim || 0;
  const dias = Math.ceil((fim - Date.now()) / DIA);
  const validade = fim ? dataISO(new Date(fim)) : "";
  return { modo: !fim || dias < 0 ? "vencida" : l.plano === "teste" ? "teste" : "licenca", ativo: fim > Date.now(), dias: Math.max(0, dias), validade, preco: +l.preco || 0 };
}

/* ---------- gravar ---------- */
function msgErro(e) {
  const c = (e && e.code) || "";
  if (/permission-denied/.test(c)) return "A licença venceu ou esta conta não tem permissão. Fale com o suporte.";
  return "Não foi possível salvar: " + ((e && e.message) || e);
}
function gravar(ops, okMsg) {
  if (!banco) return;
  // o aparelho mostra a mudança na hora; a nuvem recebe quando houver internet
  banco.aplicar(ops).then(() => { }, e => toast(msgErro(e)));
  if (okMsg) toast(okMsg);
}
const travadoLicenca = () => { if (licenca().ativo) return false; toast("Licença vencida. Novos pedidos estão bloqueados."); return true };
const movEstoque = (pid, delta) => { const p = prod(pid); return p && p.controla && delta ? [{ op: "set", p: "dados/estoque", d: { [pid]: INC(arred(delta)) } }] : [] };
const baseComanda = key => { const [tipo, n] = key.split("-"); return { tipo, n: +n } };

function addItem(key, p, extra = {}) {
  if (travadoLicenca()) return;
  const c = S.abertas[key]; const agora = Date.now();
  const obs = (p.churras || p.coz ? extra.obs || "" : "").slice(0, 60);
  const ops = [];
  const novaComanda = !c || !itensDe(c).length;
  const cab = { ...baseComanda(key), ...(novaComanda ? { abertaEm: agora, status: "aberta" } : {}) };
  if (p.unidade === "kg") {
    const kg = arred((+extra.gramas || 0) / 1000);
    if (!(kg > 0 && kg <= 50)) { toast("Peso inválido"); return }
    const it = { pid: p.id, nome: p.nome, preco: p.preco, un: "kg", qtd: kg, t: agora, obs };
    if (p.churras) Object.assign(it, { ch: true, feitos: 0, tf: agora });
    if (p.coz) Object.assign(it, { kz: true, kf: 0, ktf: agora, dev: APARELHO });
    ops.push({ op: "set", p: "abertas/" + key, d: { ...cab, itens: { [uid()]: it } } }, ...movEstoque(p.id, -kg));
  } else {
    const ex = itensDe(c).find(i => i.pid === p.id && i.un !== "kg" && (i.obs || "") === obs);
    if (ex) {
      const d = { qtd: INC(1) };
      if (ex.ch && (ex.feitos || 0) >= ex.qtd) d.tf = agora;
      if (ex.kz) { d.dev = APARELHO; if ((ex.kf || 0) >= ex.qtd) d.ktf = agora }
      ops.push({ op: "set", p: "abertas/" + key, d: { ...cab, itens: { [ex.id]: d } } });
    } else {
      const it = { pid: p.id, nome: p.nome, preco: p.preco, un: "un", qtd: 1, t: agora, obs };
      if (p.churras) Object.assign(it, { ch: true, feitos: 0, tf: agora });
      if (p.coz) Object.assign(it, { kz: true, kf: 0, ktf: agora, dev: APARELHO });
      ops.push({ op: "set", p: "abertas/" + key, d: { ...cab, itens: { [uid()]: it } } });
    }
    ops.push(...movEstoque(p.id, -1));
  }
  gravar(ops);
}
function mudarQtd(key, id, delta) {
  const c = S.abertas[key]; const it = c && c.itens && c.itens[id]; if (!it || it.un === "kg") return;
  if (delta > 0 && travadoLicenca()) return;
  const nova = it.qtd + delta;
  if (nova <= 0) return removerItem(key, id);
  const d = { qtd: INC(delta) };
  if (it.ch) { if (delta > 0 && (it.feitos || 0) >= it.qtd) d.tf = Date.now(); if ((it.feitos || 0) > nova) d.feitos = nova }
  if (it.kz) { if (delta > 0) { d.dev = APARELHO; if ((it.kf || 0) >= it.qtd) d.ktf = Date.now() } if ((it.kf || 0) > nova) d.kf = nova }
  gravar([{ op: "set", p: "abertas/" + key, d: { ...baseComanda(key), itens: { [id]: d } } }, ...movEstoque(it.pid, -delta)]);
}
function removerItem(key, id) {
  const c = S.abertas[key]; const it = c && c.itens && c.itens[id]; if (!it) return;
  const resta = itensDe(c).filter(i => i.id !== id).length;
  gravar([resta ? { op: "set", p: "abertas/" + key, d: { itens: { [id]: DEL } } } : { op: "delete", p: "abertas/" + key }, ...movEstoque(it.pid, it.qtd)]);
}
function marcarPronto(key, id) {
  const c = S.abertas[key]; if (!c) return;
  const lista = id ? [{ id, ...(c.itens || {})[id] }] : itensDe(c);
  const itens = {};
  for (const it of lista) if (it.ch) itens[it.id] = { feitos: it.qtd, prontoEm: Date.now() };
  if (Object.keys(itens).length) gravar([{ op: "set", p: "abertas/" + key, d: { itens } }]);
}
function marcarProntoCoz(key, id) {
  const c = S.abertas[key]; if (!c) return;
  const lista = id ? [{ id, ...(c.itens || {})[id] }] : itensDe(c);
  const itens = {};
  for (const it of lista) if (it.kz) itens[it.id] = { kf: it.qtd, kpe: Date.now() };
  if (Object.keys(itens).length) gravar([{ op: "set", p: "abertas/" + key, d: { itens } }]);
}
/* aviso no celular do garçom quando a cozinha marca pronto */
function verificarProntos() {
  const atual = new Set(), novos = [];
  for (const c of Object.values(S.abertas)) for (const i of itensDe(c)) {
    if (!i.kz || !i.kpe || pendenteCoz(i) > 0) continue;
    const k = c.id + ":" + i.id + ":" + i.kpe; atual.add(k);
    if (prontosVistos && !prontosVistos.has(k) && (!i.dev || i.dev === APARELHO)) novos.push({ k, onde: nomeTipo(c.tipo) + " " + c.n, txt: i.qtd + "× " + i.nome });
  }
  prontosVistos = atual;
  if (!novos.length || !(S.papel === "garcom" || ehCaixa())) return;
  S.avisos.push(...novos);
  try { if (navigator.vibrate) navigator.vibrate([400, 150, 400, 150, 600]) } catch (e) { }
  if (S.somLigado) bip();
}
function faixaAvisos() {
  if (!S.avisos.length) return "";
  return S.avisos.map((a, n) => `<div class="aviso pronto-coz"><span><b>Pronto na cozinha · ${esc(a.onde)}</b> ${esc(a.txt)}</span><button class="btn peq ouro" data-act="okAviso" data-n="${n}">Peguei</button></div>`).join("");
}
function fecharConta() {
  const key = S.open, c = S.abertas[key]; if (!c || !ehCaixa()) return;
  const cl = S.closing; const pct = cfg().taxaServico || 0;
  const subtotal = Math.round(totalDe(c) * 100) / 100;
  const taxa = cl.taxa && pct > 0 ? Math.round(subtotal * pct) / 100 : 0;
  const total = Math.round((subtotal + taxa) * 100) / 100;
  const rec = num(cl.recebido) || 0;
  const recebido = cl.pag === "Dinheiro" && rec > total ? rec : total;
  const { tipo, n } = baseComanda(key);
  const reg = {
    tipo, n, itens: itensDe(c).map(i => ({ pid: i.pid, nome: i.nome, preco: i.preco, un: i.un || "un", qtd: i.qtd, ...(i.obs ? { obs: i.obs } : {}) })),
    subtotal, taxa, taxaPct: taxa ? pct : 0, pessoas: Math.max(1, parseInt(cl.pessoas) || 1), total, pagamento: cl.pag,
    recebido, troco: Math.round(Math.max(0, recebido - total) * 100) / 100, abertaEm: c.abertaEm || Date.now(), fechadaEm: Date.now(), dia: diaCaixa(), aparelho: S.usuario && S.usuario.email || "",
  };
  const id = uid();
  gravar([{ op: "set", p: "fechadas/" + id, d: reg }, { op: "delete", p: "abertas/" + key }]);
  fecharPainel();
  S.ultimo = { id, ...reg };
  toast(nomeTipo(tipo) + " " + n + " fechada · " + brl(total)); render();
}
function cancelarComanda(key) {
  const c = S.abertas[key]; if (!c) return;
  gravar([{ op: "delete", p: "abertas/" + key }, ...itensDe(c).flatMap(i => movEstoque(i.pid, i.qtd))], "Comanda cancelada");
}

/* ---------- PIN do caixa ---------- */
async function hashPin(pin) {
  const dados = new TextEncoder().encode("mestre-espetinho:" + (S.usuario && S.usuario.uid) + ":" + pin);
  if (crypto.subtle) { const h = await crypto.subtle.digest("SHA-256", dados); return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, "0")).join("") }
  let h = 0; for (const b of dados) h = (h * 31 + b) >>> 0; return "s" + h; // navegador antigo sem https
}
const LIBERADO_HORAS = 14;
function caixaJaLiberado() { const t = +lerLocal("me_caixa_ate") || 0; return t > Date.now() }

/* ---------- conexão com a nuvem ---------- */
function pararOuvir() { for (const k of Object.keys(desligar)) { if (desligar[k]) { desligar[k](); desligar[k] = null } } }
function ouvirLoja() {
  pararOuvir();
  S.lojaPronta = false; S.loja = null; S.abertas = {}; S.estoque = {};
  desligar.loja = banco.ouvirDoc("", (d, meta) => {
    if (meta && meta.erro) { S.err = "Sem permissão para abrir os dados desta conta."; render(); return }
    if (!d) { if (!meta.doCache) criarLoja(); return }
    S.loja = d; S.lojaPronta = true; S.err = ""; marca(); render();
  });
  desligar.abertas = banco.ouvirColecao("abertas", null, (lista, meta) => {
    S.abertas = Object.fromEntries(lista.map(c => [c.id, { ...c, status: c.status || "aberta", abertaEm: c.abertaEm || Math.min(...itensDe(c).map(i => i.t), Date.now()) }]));
    S.pendente = !!(meta && meta.pendente); verificarProntos(); render();
  });
  desligar.estoque = banco.ouvirDoc("dados/estoque", d => { S.estoque = d || {}; render() });
  desligar.logo = banco.ouvirDoc("dados/logo", d => { S.logo = d && d.img ? d.img : null; marca(); render() });
  desligar.hoje = banco.ouvirColecao("fechadas", [["dia", "==", diaCaixa()]], lista => { S.fechadasHoje = lista; if (S.dia === diaCaixa()) S.fechadas = lista.slice().sort((a, b) => b.fechadaEm - a.fechadaEm); render() });
}
function ouvirDia() {
  if (desligar.fechadas) { desligar.fechadas(); desligar.fechadas = null }
  if (S.dia === diaCaixa()) { S.fechadas = S.fechadasHoje.slice().sort((a, b) => b.fechadaEm - a.fechadaEm); render(); return }
  desligar.fechadas = banco.ouvirColecao("fechadas", [["dia", "==", S.dia]], lista => { S.fechadas = lista.sort((a, b) => b.fechadaEm - a.fechadaEm); render() });
}
function criarLoja() {
  if (criarLoja.feito) return; criarLoja.feito = true;
  const fim = Date.now() + (M.diasTeste || 7) * DIA;
  banco.aplicar([
    { op: "set", p: "", d: { config: { nome: "", numMesas: 20, numFichas: 20, taxaServico: 0, produtos: CARDAPIO_INICIAL }, licenca: { plano: "teste", fim }, email: S.usuario.email || "", criadaEm: Date.now() } },
  ]).then(() => banco.aplicar([{ op: "set", p: "dados/estoque", d: ESTOQUE_INICIAL }])).catch(e => toast(msgErro(e)));
}

/* ---------- logo ---------- */
function marca() {
  const lg = S.logo, nome = esc(cfg().nome || "Sistema para espetinho");
  const side = document.getElementById("logoSide"), topo = document.getElementById("logoTopo");
  const chave = (lg ? lg.length : 0) + "|" + nome;
  if (side.dataset.k === chave) return;
  side.dataset.k = chave;
  if (lg) {
    side.className = "logo cliente";
    side.innerHTML = `<img src="${lg}" alt="Logo ${nome}"><div><b>${nome}</b><small><svg><use href="#i-trigo"/></svg>Mestre Espetinho</small></div>`;
    topo.innerHTML = `<img src="${lg}" alt=""><b>${nome}</b><small>Mestre Espetinho</small>`;
  } else {
    side.className = "logo";
    side.innerHTML = `<svg class="marca" viewBox="0 0 48 48" aria-hidden="true"><use href="#i-trigo"/></svg><div><b>Mestre Espetinho</b><small>${nome}</small></div>`;
    topo.innerHTML = `<svg viewBox="0 0 48 48" aria-hidden="true"><use href="#i-trigo"/></svg><b>Mestre Espetinho</b>`;
  }
}
function enviarLogo(arq) {
  if (!arq || !/^image\//.test(arq.type)) { toast("Escolha uma imagem (PNG ou JPG)."); return }
  const img = new Image(), url = URL.createObjectURL(arq);
  img.onload = () => {
    const max = 320, k = Math.min(1, max / Math.max(img.width, img.height));
    const cv = document.createElement("canvas"); cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k);
    cv.getContext("2d").drawImage(img, 0, 0, cv.width, cv.height); URL.revokeObjectURL(url);
    gravar([{ op: "set", p: "dados/logo", d: { img: cv.toDataURL("image/png"), v: Date.now() } }], "Logo atualizado");
  };
  img.onerror = () => toast("Não foi possível abrir essa imagem.");
  img.src = url;
}

/* ---------- lançar ---------- */
function obsAtual(p) { if (!p || !(p.churras || p.coz)) return ""; return [S.ponto, S.obs.trim()].filter(Boolean).join(" · ") }
/* sabores: "Carne 25; Frango 22,50" -> [{nome, preco}] */
function saboresDe(p) {
  return String(p && p.sabores || "").split(/[;\n]/).map(t => t.trim()).filter(Boolean).map(t => {
    const m = t.match(/^(.*?)[\s=:-]*R?\$?\s*(\d+(?:[.,]\d{1,2})?)$/);
    return m && m[1].trim() ? { nome: m[1].trim(), preco: +m[2].replace(",", ".") } : { nome: t, preco: +p.preco || 0 };
  });
}
function lancar(p) {
  if (p.unidade === "kg") { S.peso = { pid: p.id, g: "" }; render(); return }
  if (saboresDe(p).length) { S.sabor = p.id; render(); return }
  addItem(S.open, p, { obs: obsAtual(p) });
}
function lancarSabor(i) {
  const p = prod(S.sabor); const sb = saboresDe(p)[i]; if (!p || !sb) return;
  const slug = sb.nome.toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, "-").slice(0, 30);
  addItem(S.open, { ...p, id: p.id + "~" + slug, nome: p.nome + " – " + sb.nome, preco: sb.preco }, { obs: obsAtual(p) });
  S.sabor = null; render();
}
function viewSabor(p) {
  return `<div class="peso"><p class="rotulo">${esc(p.nome)}: escolha o sabor</p>
    <div class="sabores">${saboresDe(p).map((sb, i) => `<button class="prod" data-act="sabor" data-i="${i}"><b>${esc(sb.nome)}</b><span class="num">${brl(sb.preco)}</span></button>`).join("")}</div>
    <div class="linha"><button class="btn" data-act="saborCancelar">Voltar</button></div></div>`;
}
function lancarPeso() {
  const g = parseInt(S.peso.g || "0", 10);
  if (!(g > 0)) { toast("Digite o peso em gramas."); return }
  const p = prod(S.peso.pid); S.peso = null; render();
  if (p) addItem(S.open, p, { gramas: g, obs: obsAtual(p) });
}
function fecharPainel() { S.sabor = null; S.open = null; S.closing = null; S.confirmCancel = false; S.peso = null; S.q = ""; S.cat = "Todas"; S.ponto = ""; S.obs = ""; S.editObs = null; render() }

/* ---------- cupom e planilhas ---------- */
function imprimir(reg) {
  const nome = cfg().nome || "Mestre Espetinho";
  document.getElementById("cupom").innerHTML = `${S.logo ? `<img class="clogo" src="${S.logo}" alt="">` : ""}<h3>${esc(nome)}</h3>
  <p>${nomeTipo(reg.tipo)} ${reg.n} · ${new Date(reg.fechadaEm || Date.now()).toLocaleString("pt-BR")}</p><hr>
  <table>${reg.itens.map(i => `<tr><td>${i.un === "kg" ? gTxt(i.qtd) : i.qtd + "x"} ${esc(i.nome)}${i.obs ? `<br><small>${esc(i.obs)}</small>` : ""}${i.un === "kg" ? `<br><small>${brl(i.preco)}/kg</small>` : ""}</td><td class="r">${brl(totalItem(i))}</td></tr>`).join("")}</table><hr>
  <table>${reg.taxa > 0 ? `<tr><td>Subtotal</td><td class="r">${brl(reg.subtotal)}</td></tr><tr><td>Taxa de serviço (${String(reg.taxaPct).replace(".", ",")}%)</td><td class="r">${brl(reg.taxa)}</td></tr>` : ""}
  <tr><td><b>TOTAL</b></td><td class="r"><b>${brl(reg.total)}</b></td></tr>
  ${reg.pessoas > 1 ? `<tr><td>Dividido por ${reg.pessoas}</td><td class="r">${brl(reg.total / reg.pessoas)} cada</td></tr>` : ""}
  ${reg.pagamento ? `<tr><td>${esc(reg.pagamento)}</td><td class="r">${brl(reg.recebido || reg.total)}</td></tr>` : ""}
  ${reg.troco > 0 ? `<tr><td>Troco</td><td class="r">${brl(reg.troco)}</td></tr>` : ""}</table>
  <p class="c">Obrigado e volte sempre!<br><small>Não é documento fiscal</small></p>`;
  window.print();
}
function imprimirTurno(regs) {
  const nome = cfg().nome || "Mestre Espetinho";
  const tot = regs.reduce((s, x) => s + x.total, 0), taxas = regs.reduce((s, x) => s + (x.taxa || 0), 0);
  const linhas = PAGAMENTOS.map(p => [p, regs.filter(x => x.pagamento === p).reduce((s, x) => s + x.total, 0)]).filter(x => x[1] > 0);
  document.getElementById("cupom").innerHTML = `${S.logo ? `<img class="clogo" src="${S.logo}" alt="">` : ""}<h3>${esc(nome)}</h3>
  <p><b>Fechamento · ${TURNO_NOME[S.turno]}</b><br>Caixa de ${dataBR(S.dia)} · impresso ${new Date().toLocaleString("pt-BR")}</p><hr>
  <table>${linhas.map(([p, v]) => `<tr><td>${esc(p)}</td><td class="r">${brl(v)}</td></tr>`).join("")}
  ${taxas > 0 ? `<tr><td>Taxa de serviço (já somada)</td><td class="r">${brl(taxas)}</td></tr>` : ""}
  <tr><td>Atendimentos</td><td class="r">${regs.length}</td></tr></table><hr>
  <table><tr><td><b>TOTAL</b></td><td class="r"><b>${brl(tot)}</b></td></tr></table>
  <p class="c"><small>Não é documento fiscal</small></p>`;
  window.print();
}
const csvCampo = s => '"' + String(s ?? "").replace(/"/g, '""') + '"';
const brlCsv = v => (Math.round(v * 100) / 100).toFixed(2).replace(".", ",");
const descreverItem = i => (i.un === "kg" ? Math.round(i.qtd * 1000) + "g " : i.qtd + "x ") + i.nome + (i.obs ? " (" + i.obs + ")" : "");
function livroCaixa(registros, titulo) {
  const L = [csvCampo(titulo), "", ["Data", "Hora", "Turno", "Comanda", "Itens", "Forma de pagamento", "Taxa de serviço (R$)", "Valor (R$)"].map(csvCampo).join(";")];
  const por = {}, porT = { dia: 0, noite: 0 }; let total = 0, taxas = 0;
  for (const r of registros.slice().sort((a, b) => a.fechadaEm - b.fechadaEm)) {
    const d = new Date(r.fechadaEm);
    L.push([dataBR(dataISO(d)), d.toTimeString().slice(0, 5), turnoDe(r) === "noite" ? "Noite" : "Dia", nomeTipo(r.tipo) + " " + r.n, r.itens.map(descreverItem).join(", "), r.pagamento, brlCsv(r.taxa || 0), brlCsv(r.total)].map(csvCampo).join(";"));
    por[r.pagamento] = (por[r.pagamento] || 0) + r.total; porT[turnoDe(r)] += r.total; total += r.total; taxas += r.taxa || 0;
  }
  const lin = (a, b) => L.push(["", "", "", "", "", a, "", b].map(csvCampo).join(";"));
  L.push(""); lin("RESUMO", "");
  for (const [p, v] of Object.entries(por)) lin(p, brlCsv(v));
  if (porT.dia && porT.noite) { lin("Turno do dia", brlCsv(porT.dia)); lin("Turno da noite", brlCsv(porT.noite)) }
  lin("Taxa de serviço (já somada)", brlCsv(taxas));
  lin("TOTAL", brlCsv(total));
  lin("Atendimentos", String(registros.length));
  return "﻿" + L.join("\r\n");
}
function baixar(nome, conteudo, tipo) {
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([conteudo], { type: tipo })); a.download = nome;
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove() }, 1000);
}
async function baixarLivroMes() {
  const [ano, mes] = S.dia.split("-");
  try {
    const regs = await banco.lerColecao("fechadas", [["dia", ">=", `${ano}-${mes}-01`], ["dia", "<=", `${ano}-${mes}-31`]]);
    baixar(`livro-caixa-${ano}-${mes}.csv`, livroCaixa(regs, `${cfg().nome || "Espetinho"} - Livro caixa de ${mes}/${ano}`), "text/csv;charset=utf-8");
  } catch (e) { toast("Precisa de internet para juntar o mês inteiro.") }
}
async function baixarCopia() {
  try {
    const fechadas = await banco.lerColecao("fechadas", null);
    const movimentos = await banco.lerColecao("movimentos", null);
    baixar(`mestre-espetinho-copia-${hoje()}.json`, JSON.stringify({ geradoEm: new Date().toISOString(), loja: S.loja, estoque: S.estoque, abertas: S.abertas, fechadas, movimentos }, null, 1), "application/json");
  } catch (e) { toast("Precisa de internet para baixar a cópia completa.") }
}

/* ---------- telas: entrada ---------- */
function telaLogin() {
  const L = S.login;
  const titulo = { entrar: "Entrar no espetinho", criar: "Criar conta do espetinho", esqueci: "Recuperar a senha" }[L.modo];
  return `<div class="login-fundo"><form class="login cartao" id="formLogin" autocomplete="on">
    <svg class="login-marca" viewBox="0 0 48 48"><use href="#i-trigo"/></svg>
    <h2>Mestre Espetinho</h2><p>${titulo}</p>
    <label class="campo">E-mail do espetinho<input type="email" id="lgEmail" value="${esc(L.email)}" autocomplete="username" inputmode="email"></label>
    ${L.modo !== "esqueci" ? `<label class="campo">Senha<input type="password" id="lgSenha" value="${esc(L.senha)}" autocomplete="${L.modo === "criar" ? "new-password" : "current-password"}"></label>` : ""}
    ${L.modo === "criar" ? `<label class="campo">Repita a senha<input type="password" id="lgSenha2" value="${esc(L.senha2)}" autocomplete="new-password"></label>
      <small class="login-dica">Use o mesmo e-mail e senha em todos os celulares do espetinho. Começa com ${M.diasTeste || 7} dias de teste grátis.</small>` : ""}
    ${L.erro ? `<div class="aviso perigo" style="margin:0"><span>${esc(L.erro)}</span></div>` : ""}
    ${L.ok ? `<div class="aviso ok" style="margin:0"><span>${esc(L.ok)}</span></div>` : ""}
    <button class="btn ouro bloco" type="submit" ${L.ocupado ? "disabled" : ""}>${L.ocupado ? "Aguarde…" : L.modo === "entrar" ? "Entrar" : L.modo === "criar" ? "Criar conta e começar o teste" : "Enviar e-mail para criar nova senha"}</button>
    ${L.modo === "entrar" ? `<button class="btn limpo bloco" type="button" data-act="lgModo" data-m="criar">Primeira vez? Criar conta</button><button class="btn limpo bloco" type="button" data-act="lgModo" data-m="esqueci">Esqueci a senha</button>`
      : `<button class="btn limpo bloco" type="button" data-act="lgModo" data-m="entrar">Voltar</button>`}
    <small class="login-dica">Mestre Espetinho ${VERSAO}</small>
  </form></div>`;
}
function telaPapel() {
  const op = (p, t, d, ic) => `<button class="papel cartao" data-act="papel" data-p="${p}"><svg><use href="#${ic}"/></svg><b>${t}</b><span>${d}</span></button>`;
  return `<div class="login-fundo"><div class="papeis">
    ${S.logo ? `<img class="login-logo" src="${S.logo}" alt="">` : `<svg class="login-marca" viewBox="0 0 48 48"><use href="#i-trigo"/></svg>`}
    <h2>${esc(cfg().nome || "Mestre Espetinho")}</h2><p>Este aparelho vai ser usado como:</p>
    ${op("garcom", "Atendente", "Lança os pedidos nas mesas e no balcão.", "i-mesa")}
    ${op("churrasqueira", "Churrasqueira", "Mostra o que vai para a brasa. Fica perto da churrasqueira.", "i-fogo")}
    ${op("cozinha", "Cozinha", "Mostra as porções e jantinhas para preparar. Avisa o garçom quando fica pronto.", "i-panela")}
    ${op("caixa", "Caixa", "Fecha as contas, vê o caixa do dia, estoque e cardápio. Pede o PIN.", "i-caixa")}
    <button class="btn limpo" data-act="sairConta">Sair da conta ${esc(S.usuario && S.usuario.email || "")}</button>
  </div></div>`;
}
function telaPin() {
  const P = S.pin; const temPin = !!(S.loja && S.loja.pin);
  const visor = (P.etapa === 1 ? P.v : P.v2).replace(/./g, "•");
  const msg = temPin ? "Digite o PIN do caixa" : P.etapa === 1 ? "Crie um PIN de 4 a 6 números para o caixa" : "Repita o PIN";
  return `<div class="login-fundo"><div class="login cartao">
    <svg class="login-marca" viewBox="0 0 24 24"><use href="#i-caixa"/></svg><h2>Caixa</h2><p>${msg}</p>
    <div class="pin-visor num">${visor || "&nbsp;"}</div>
    ${P.erro ? `<div class="aviso perigo" style="margin:0"><span>${esc(P.erro)}</span></div>` : ""}
    <div class="teclado">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => `<button data-act="pinTecla" data-k="${n}">${n}</button>`).join("")}
      <button data-act="pinTecla" data-k="C" aria-label="Limpar">C</button><button data-act="pinTecla" data-k="0">0</button><button data-act="pinTecla" data-k="<" aria-label="Apagar">⌫</button></div>
    <button class="btn ouro bloco" data-act="pinOk">${temPin ? "Entrar no caixa" : P.etapa === 1 ? "Continuar" : "Criar PIN"}</button>
    <button class="btn limpo bloco" data-act="trocarPapel">Usar como atendente, churrasqueira ou cozinha</button>
    ${temPin ? `<small class="login-dica">Esqueceu o PIN? Saia da conta e entre de novo com o e-mail e a senha do espetinho: o sistema pede um PIN novo.</small>` : ""}
  </div></div>`;
}
async function confirmarPin() {
  const P = S.pin; P.erro = "";
  const temPin = !!(S.loja && S.loja.pin);
  if (temPin) {
    if ((await hashPin(P.v)) === S.loja.pin) { liberarCaixa(); }
    else { P.erro = "PIN incorreto."; P.v = "" }
  } else if (P.etapa === 1) {
    if (P.v.length < 4) P.erro = "O PIN precisa ter pelo menos 4 números."; else P.etapa = 2;
  } else {
    if (P.v !== P.v2) { P.erro = "Os dois PINs não são iguais. Comece de novo."; P.v = P.v2 = ""; P.etapa = 1 }
    else { gravar([{ op: "set", p: "", d: { pin: await hashPin(P.v) } }]); liberarCaixa(); toast("PIN do caixa criado") }
  }
  render();
}
function liberarCaixa() { S.caixaLiberado = true; S.pin = { v: "", v2: "", etapa: 1, erro: "" }; guardar("me_caixa_ate", String(Date.now() + LIBERADO_HORAS * 3600000)); S.view = "mesas" }
function bloquearCaixa() { S.caixaLiberado = false; guardar("me_caixa_ate", null); S.open = null; render() }

/* ---------- telas: trabalho ---------- */
const TITULOS = { mesas: "Salão", fichas: "Balcão", grelha: "Churrasqueira", cozinha: "Cozinha", caixa: "Caixa do dia", estoque: "Estoque", cardapio: "Cardápio", config: "Ajustes" };

function faixaLicenca() {
  const l = licenca(); if (!S.lojaPronta) return "";
  const contato = ehCaixa() ? `<button class="btn peq" data-act="view" data-v="config">Pagar com Pix</button>` : "";
  if (!l.ativo) return `<div class="aviso perigo"><span><b>Licença vencida.</b> Novos pedidos estão bloqueados. As vendas continuam salvas.</span>${contato}</div>`;
  if (!ehCaixa()) return "";
  if (l.modo === "teste" && l.dias <= 3) return `<div class="aviso amarelo"><span>Período de teste: faltam <b>${l.dias} dia(s)</b>.</span>${contato}</div>`;
  if (l.modo === "licenca" && l.dias <= 5) return `<div class="aviso amarelo"><span>A licença vence em <b>${dataBR(l.validade)}</b> (${l.dias} dia(s)).</span>${contato}</div>`;
  return "";
}
function grade(tipo) {
  const qtd = tipo === "mesa" ? cfg().numMesas : cfg().numFichas;
  let h = "";
  for (let n = 1; n <= qtd; n++) {
    const c0 = S.abertas[tipo + "-" + n]; const its = itensDe(c0); const c = its.length ? c0 : null;
    const st = !c ? "" : c.status === "conta" ? "conta" : "occ";
    const fogo = its.reduce((s, i) => s + pendente(i), 0);
    h += `<button class="mesa ${st}" data-act="abrir" data-k="${tipo}-${n}" aria-label="${nomeTipo(tipo)} ${n}">
      <span class="rot">${!c ? "Livre" : c.status === "conta" ? "Conta" : "Ocupada"}</span><span class="n num">${n}</span>
      ${c ? `<span class="val num">${brl(totalDe(c))}</span><span class="info num">${its.length} ${its.length === 1 ? "item" : "itens"} · ${minutos(c.abertaEm)}</span>` : ""}
      ${fogo ? `<span class="brasa-tag" title="Espetos na churrasqueira"><svg><use href="#i-fogo"/></svg>${fogo}</span>` : ""}</button>`;
  }
  return h ? `<div class="grade">${h}</div>` : `<div class="vazio">Nenhuma ${tipo === "mesa" ? "mesa" : "comanda de balcão"} configurada. Ajuste a quantidade em Ajustes.</div>`;
}
function viewGrade(tipo) {
  const abertas = Object.values(S.abertas).filter(c => c.tipo === tipo && itensDe(c).length);
  const conta = abertas.filter(c => c.status === "conta").length;
  const aberto = abertas.reduce((s, c) => s + totalDe(c), 0);
  return `<div class="resumo"><span class="chip"><b class="num">${abertas.length}</b> abertas</span>
    <span class="chip"><b class="num">${conta}</b> pediram a conta</span><span class="chip"><b class="num">${brl(aberto)}</b> em aberto</span>
    <span class="legenda chip" style="border-style:dashed"><span><i style="--c:var(--line2)"></i>Livre</span><span><i style="--c:var(--occ)"></i>Ocupada</span><span><i style="--c:var(--conta)"></i>Conta</span></span></div>
  ${S.ultimo && ehCaixa() ? `<div class="ultima cartao"><span>Última conta: <b>${nomeTipo(S.ultimo.tipo)} ${S.ultimo.n}</b> · <b class="num">${brl(S.ultimo.total)}</b> no ${esc(S.ultimo.pagamento)}${S.ultimo.troco > 0 ? ` · troco <b class="num">${brl(S.ultimo.troco)}</b>` : ""}</span>
    <button class="btn peq" data-act="printUlt">Imprimir cupom</button><button class="btn limpo peq" data-act="limparUlt">Dispensar</button></div>` : ""}
  ${grade(tipo)}`;
}

/* ---------- churrasqueira ---------- */
function filaChurrasqueira() {
  const grupos = [];
  for (const [key, c] of Object.entries(S.abertas)) {
    const its = itensDe(c).filter(i => pendente(i) > 0);
    if (!its.length) continue;
    grupos.push({ key, c, its, desde: Math.min(...its.map(i => i.tf || i.t)), qtd: its.reduce((s, i) => s + (i.un === "kg" ? 1 : pendente(i)), 0) });
  }
  return grupos.sort((a, b) => a.desde - b.desde);
}
S.somLigado = lerLocal("me_som") !== "0";
let somCtx = null, ultimaFila = null;
// Sino bem alto: 3 badaladas de sino (vários harmônicos), com compressor para sair no volume máximo sem distorcer
function bip() {
  try {
    somCtx = somCtx || new (window.AudioContext || window.webkitAudioContext)();
    if (somCtx.state === "suspended") somCtx.resume();
    const ctx = somCtx, t0 = ctx.currentTime + 0.02;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18; comp.knee.value = 6; comp.ratio.value = 8; comp.attack.value = 0.002; comp.release.value = 0.25;
    const mestre = ctx.createGain(); mestre.gain.value = 1.6;
    comp.connect(mestre).connect(ctx.destination);
    const PARCIAIS = [[1, 1, 1.6], [2.0, 0.6, 1.2], [2.76, 0.45, 0.9], [5.4, 0.25, 0.5], [8.93, 0.12, 0.3]]; // [multiplicador, volume, duração]
    const badalada = (t, f) => {
      for (const [m, v, d] of PARCIAIS) {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = "sine"; o.frequency.value = f * m;
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
        o.connect(g).connect(comp); o.start(t); o.stop(t + d + 0.05);
      }
      // batida metálica no início
      const n = ctx.createBufferSource(), b = ctx.createBuffer(1, ctx.sampleRate * 0.03, ctx.sampleRate), dd = b.getChannelData(0);
      for (let k = 0; k < dd.length; k++) dd[k] = (Math.random() * 2 - 1) * (1 - k / dd.length);
      const hp = ctx.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 3000;
      const gn = ctx.createGain(); gn.gain.value = 0.5; n.buffer = b; n.connect(hp).connect(gn).connect(comp); n.start(t);
    };
    badalada(t0, 880); badalada(t0 + 0.45, 880); badalada(t0 + 0.9, 1046.5);
    if (navigator.vibrate) navigator.vibrate([400, 150, 400, 150, 600]);
  } catch (e) { }
}
function avisarSom(n) {
  if (!S.lojaPronta) return;
  if (ultimaFila !== null && n > ultimaFila && S.somLigado && (CHURRAS() || S.view === "grelha")) bip();
  ultimaFila = n;
}
function filaCozinha() {
  const grupos = [];
  for (const [key, c] of Object.entries(S.abertas)) {
    const its = itensDe(c).filter(i => pendenteCoz(i) > 0);
    if (!its.length) continue;
    grupos.push({ key, c, its, desde: Math.min(...its.map(i => i.ktf || i.t)), qtd: its.reduce((s, i) => s + (i.un === "kg" ? 1 : pendenteCoz(i)), 0) });
  }
  return grupos.sort((a, b) => a.desde - b.desde);
}
let ultimaFilaCoz = null;
function avisarSomCoz(n) {
  if (!S.lojaPronta) return;
  if (ultimaFilaCoz !== null && n > ultimaFilaCoz && S.somLigado && (COZ() || S.view === "cozinha")) bip();
  ultimaFilaCoz = n;
}
function viewCozinha() {
  const fila = filaCozinha();
  const total = fila.reduce((s, g) => s + g.qtd, 0);
  const cor = t => { const m = (Date.now() - t) / 60000; return m >= 25 ? "atrasado" : m >= 15 ? "demorando" : "" };
  return `<div class="resumo"><span class="chip"><b class="num">${total}</b> no preparo</span><span class="chip"><b class="num">${fila.length}</b> ${fila.length === 1 ? "pedido" : "pedidos"}</span>
    <button class="btn peq" data-act="som">${S.somLigado ? "Som de aviso: ligado" : "Som de aviso: desligado"}</button></div>
  ${fila.length ? `<div class="grelha">${fila.map(g => { const nome = nomeTipo(g.c.tipo) + " " + g.c.n; return `<section class="pedido-brasa cartao ${cor(g.desde)}">
    <header><h3>${esc(nome)}</h3><span class="num tempo">${minutos(g.desde)}</span></header>
    <ul>${g.its.map(i => `<li><span class="q num">${i.un === "kg" ? gTxt(i.qtd) : pendenteCoz(i) + "×"}</span><span class="nm"><b>${esc(i.nome)}</b>${i.obs ? `<em>${esc(i.obs)}</em>` : ""}</span>
      <button class="btn peq" data-act="prontoCoz" data-k="${g.key}" data-id="${i.id}">Pronto</button></li>`).join("")}</ul>
    ${g.its.length > 1 ? `<button class="btn ouro tudo" data-act="prontoCozTudo" data-k="${g.key}" data-nome="${esc(nome)}">Tudo pronto</button>` : ""}
  </section>` }).join("")}</div>`
    : `<div class="vazio grande"><svg><use href="#i-panela"/></svg><b>Nenhuma porção para preparar</b>Os pedidos aparecem aqui assim que o atendente lança. Ao tocar em Pronto, o celular do garçom vibra.</div>`}
  ${COZ() ? `<p class="dica-som">Toque em qualquer lugar da tela uma vez para liberar o som de aviso.</p>` : ""}`;
}
function viewGrelha() {
  const fila = filaChurrasqueira();
  const total = fila.reduce((s, g) => s + g.qtd, 0);
  const cor = t => { const m = (Date.now() - t) / 60000; return m >= 20 ? "atrasado" : m >= 10 ? "demorando" : "" };
  return `<div class="resumo"><span class="chip"><b class="num">${total}</b> na brasa</span><span class="chip"><b class="num">${fila.length}</b> ${fila.length === 1 ? "pedido" : "pedidos"}</span>
    <button class="btn peq" data-act="som">${S.somLigado ? "Som de aviso: ligado" : "Som de aviso: desligado"}</button></div>
  ${fila.length ? `<div class="grelha">${fila.map(g => { const nome = nomeTipo(g.c.tipo) + " " + g.c.n; return `<section class="pedido-brasa cartao ${cor(g.desde)}">
    <header><h3>${esc(nome)}</h3><span class="num tempo">${minutos(g.desde)}</span></header>
    <ul>${g.its.map(i => `<li><span class="q num">${i.un === "kg" ? gTxt(i.qtd) : pendente(i) + "×"}</span><span class="nm"><b>${esc(i.nome)}</b>${i.obs ? `<em>${esc(i.obs)}</em>` : ""}</span>
      <button class="btn peq" data-act="pronto" data-k="${g.key}" data-id="${i.id}">Pronto</button></li>`).join("")}</ul>
    ${g.its.length > 1 ? `<button class="btn ouro tudo" data-act="prontoTudo" data-k="${g.key}" data-nome="${esc(nome)}">Tudo pronto</button>` : ""}
  </section>` }).join("")}</div>`
    : `<div class="vazio grande"><svg><use href="#i-fogo"/></svg><b>Nada na brasa agora</b>Os espetos aparecem aqui assim que o atendente lança o pedido.</div>`}
  ${CHURRAS() ? `<p class="dica-som">Toque em qualquer lugar da tela uma vez para liberar o som de aviso.</p>` : ""}`;
}

function viewCaixa() {
  const todas = S.fechadas;
  const somaT = t => todas.filter(x => turnoDe(x) === t).reduce((s, x) => s + x.total, 0);
  const f = S.turno === "todos" ? todas : todas.filter(x => turnoDe(x) === S.turno); const tot = f.reduce((s, x) => s + x.total, 0);
  const ehHoje = S.dia === diaCaixa();
  const taxas = f.reduce((s, x) => s + (x.taxa || 0), 0);
  const por = PAGAMENTOS.map(p => ({ p, v: f.filter(x => x.pagamento === p).reduce((s, x) => s + x.total, 0) }));
  const aberto = Object.values(S.abertas).reduce((s, c) => s + totalDe(c), 0);
  return `<div class="barra-ferr"><label class="campo">Dia <input type="date" id="dia" class="inp" value="${S.dia}" style="width:auto"></label>
    <button class="btn" data-act="livroDia">Baixar livro caixa ${S.turno === "todos" ? "do dia" : "do turno"}</button><button class="btn" data-act="livroMes">Livro caixa do mês</button><button class="btn" data-act="printTurno">Imprimir fechamento</button></div>
  <div class="linha" style="margin-bottom:12px">${["todos", "dia", "noite"].map(t => `<button class="btn ${S.turno === t ? "ouro" : ""}" data-act="turno" data-t="${t}">${TURNO_NOME[t]}</button>`).join("")}</div>
  <p style="color:var(--muted);margin:-4px 0 12px;font-size:13px">Dia: de ${VIRADA}h às ${inicioNoite()}h · Noite: das ${inicioNoite()}h até ${VIRADA}h da madrugada (conta no caixa do dia em que começou). O horário muda em Ajustes.</p>
  <div class="kpis">
    <div class="kpi cartao dest"><small>${S.turno === "todos" ? "Total recebido" : TURNO_NOME[S.turno]} ${ehHoje ? "hoje" : "em " + dataBR(S.dia)}</small><b class="num">${brl(tot)}</b></div>
    ${por.map(x => `<div class="kpi cartao"><small>${x.p}</small><b class="num">${brl(x.v)}</b><div class="barra"><i style="width:${tot ? Math.round(x.v / tot * 100) : 0}%"></i></div></div>`).join("")}
    <div class="kpi cartao"><small>Atendimentos</small><b class="num">${f.length}</b></div>
    <div class="kpi cartao"><small>Ticket médio</small><b class="num">${brl(f.length ? tot / f.length : 0)}</b></div>
    ${taxas > 0 ? `<div class="kpi cartao"><small>Taxa de serviço</small><b class="num">${brl(taxas)}</b></div>` : ""}
    ${S.turno === "todos" ? `<div class="kpi cartao"><small>Turno do dia</small><b class="num">${brl(somaT("dia"))}</b></div><div class="kpi cartao"><small>Turno da noite</small><b class="num">${brl(somaT("noite"))}</b></div>` : ""}
    ${ehHoje ? `<div class="kpi cartao"><small>Ainda em aberto</small><b class="num">${brl(aberto)}</b></div>` : ""}
  </div>
  <div class="secao"><h2>Contas fechadas</h2><span>${f.length} ${S.turno === "todos" ? "no dia" : "no turno"}</span></div>
  ${f.length ? `<div class="cartao tabela"><table><thead><tr><th>Hora</th><th>Comanda</th><th>Itens</th><th>Pagamento</th><th class="r">Total</th><th></th></tr></thead><tbody>
   ${f.map((x, i) => `<tr><td class="num">${hora(x.fechadaEm)}<br><small style="color:var(--muted)">${turnoDe(x) === "noite" ? "noite" : "dia"}</small></td><td class="nowrap"><b>${nomeTipo(x.tipo)} ${x.n}</b></td>
   <td class="it">${esc(x.itens.map(descreverItem).join(", "))}</td>
   <td class="nowrap">${esc(x.pagamento)}${x.troco > 0 ? `<br><small style="color:var(--muted)">troco ${brl(x.troco)}</small>` : ""}</td>
   <td class="r num nowrap"><b>${brl(x.total)}</b>${x.taxa > 0 ? `<br><small style="color:var(--muted)">taxa ${brl(x.taxa)}</small>` : ""}</td><td class="r"><button class="btn peq" data-act="printF" data-i="${todas.indexOf(x)}">Cupom</button></td></tr>`).join("")}
   </tbody></table></div>` : `<div class="vazio">Nenhuma conta fechada ${S.turno === "todos" ? "neste dia" : "neste turno"}.</div>`}`;
}

function viewEstoque() {
  const ps = cfg().produtos || []; const vend = vendidoHoje();
  const ctrl = ps.filter(p => p.controla);
  const baixos = ctrl.filter(p => situacao(p).cls !== "ok");
  const linha = p => {
    const q = S.estoque[p.id] || 0; const s = situacao(p);
    const ref = Math.max(p.minimo * 3, q, 1); const pct = Math.max(0, Math.min(100, q / ref * 100));
    const cor = s.cls === "ok" ? "var(--ok)" : s.cls === "baixo" ? "var(--aviso)" : "var(--perigo)";
    const form = S.estForm && S.estForm.pid === p.id;
    return `<tr><td><b>${esc(p.nome)}</b><br><small style="color:var(--muted)">${esc(p.cat)} · vendido por ${p.unidade === "kg" ? "quilo" : "unidade"}</small></td>
      <td class="num nowrap"><b>${qtdTxt(q, p.unidade)}</b><span class="nivel"><i style="width:${pct}%;background:${cor}"></i></span></td>
      <td class="num nowrap">${qtdTxt(vend[p.id] || 0, p.unidade)}</td>
      <td class="num nowrap">${qtdTxt(p.minimo || 0, p.unidade)}</td>
      <td><span class="pill ${s.cls}">${s.txt}</span></td>
      <td class="r">${form ? `<div class="form-est"><span style="color:var(--muted);font-size:13px">${S.estForm.tipo === "ajuste" ? "Quantidade contada" : "Quanto entrou"} (${p.unidade})</span>
        <input id="estQtd" inputmode="decimal" value="${esc(S.estForm.v)}" placeholder="0" aria-label="Quantidade">
        <button class="btn ouro peq" data-act="estSalvar">Confirmar</button><button class="btn limpo peq" data-act="estCancelar">Cancelar</button></div>`
        : `<div class="est-acao"><button class="btn peq" data-act="estAbrir" data-pid="${p.id}" data-t="entrada">+ Entrada</button><button class="btn limpo peq" data-act="estAbrir" data-pid="${p.id}" data-t="ajuste">Ajustar contagem</button></div>`}</td></tr>`;
  };
  return `<div class="resumo"><span class="chip"><b class="num">${ctrl.length}</b> produtos controlados</span>
    <span class="chip"><b class="num" style="color:var(--aviso)">${baixos.filter(p => situacao(p).cls === "baixo").length}</b> acabando</span>
    <span class="chip"><b class="num" style="color:var(--perigo)">${baixos.filter(p => situacao(p).cls === "zero").length}</b> zerados</span></div>
  <p style="color:var(--muted);margin:0 0 14px;max-width:70ch">Cada pedido lançado já baixa o estoque na hora. Se o pedido for cancelado ou um item removido, a quantidade volta. Use <b>+ Entrada</b> quando montar espetos ou chegar bebida, e <b>Ajustar contagem</b> depois de contar o que sobrou.</p>
  ${ctrl.length ? `<div class="cartao tabela"><table><thead><tr><th>Produto</th><th>Em estoque</th><th>Vendido hoje</th><th>Mínimo</th><th>Situação</th><th></th></tr></thead><tbody>
    ${ctrl.sort((a, b) => situacao(b).cls.localeCompare(situacao(a).cls) || a.nome.localeCompare(b.nome)).map(linha).join("")}</tbody></table></div>`
    : `<div class="vazio">Nenhum produto com controle de estoque. Marque "Controlar" no Cardápio.</div>`}
  <div class="secao"><h2>Últimas entradas e ajustes</h2></div>
  ${S.movs.length ? `<div class="cartao tabela"><table><thead><tr><th>Quando</th><th>Produto</th><th>Tipo</th><th class="r">Quantidade</th><th class="r">Ficou com</th></tr></thead><tbody>
    ${S.movs.slice(0, 30).map(m => `<tr><td class="num nowrap">${new Date(m.t).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</td><td>${esc(m.nome)}</td>
    <td>${m.tipo === "ajuste" ? "Ajuste de contagem" : "Entrada"}</td><td class="r num">${m.tipo === "ajuste" ? "" : "+"}${qtdTxt(m.qtd, m.un)}</td><td class="r num">${qtdTxt(m.depois, m.un)}</td></tr>`).join("")}</tbody></table></div>`
    : `<div class="vazio">Nenhuma entrada registrada ainda.</div>`}`;
}

function viewCardapio() {
  if (!S.draft) S.draft = (cfg().produtos || []).map(p => ({ ...p }));
  const d = S.draft;
  return `<p style="color:var(--muted);margin:0 0 14px;max-width:72ch">Marque <b>Vai p/ brasa</b> nos produtos que vão para a churrasqueira e <b>Vai p/ cozinha</b> nas porções e jantinhas: eles aparecem na tela certa assim que o atendente lança. Marque <b>Controlar</b> para acompanhar o estoque. Produtos vendidos <b>por quilo</b> pedem o peso em gramas na hora de lançar. Em <b>Sabores</b>, escreva as opções com o preço de cada uma separadas por ponto e vírgula (ex.: <i>Carne 25; Frango 22</i>): o garçom toca no produto e escolhe o sabor.</p>
  <div class="cartao cardapio-lista"><div>
   <div class="prow cab"><span>Produto</span><span>Categoria</span><span>Vende por</span><span>Preço (R$)</span><span>Preparo</span><span>Estoque</span><span>Mínimo</span><span></span></div>
   ${d.map((p, i) => `<div class="prow">
     <span class="pnome"><input id="p-n-${p.id}" data-p="${i}" data-k="nome" value="${esc(p.nome)}" placeholder="Nome do produto" aria-label="Nome"><input id="p-s-${p.id}" class="sab" data-p="${i}" data-k="sabores" value="${esc(p.sabores || "")}" placeholder="Sabores (opcional): Carne 25; Frango 22" aria-label="Sabores e preços"></span>
     <input id="p-c-${p.id}" data-p="${i}" data-k="cat" value="${esc(p.cat)}" placeholder="Categoria" aria-label="Categoria">
     <select id="p-u-${p.id}" data-p="${i}" data-k="unidade" aria-label="Vende por"><option value="un" ${p.unidade !== "kg" ? "selected" : ""}>Unidade</option><option value="kg" ${p.unidade === "kg" ? "selected" : ""}>Quilo</option></select>
     <input id="p-v-${p.id}" data-p="${i}" data-k="preco" value="${esc(typeof p.preco === "number" ? p.preco.toFixed(2).replace(".", ",") : p.preco)}" inputmode="decimal" placeholder="0,00" aria-label="Preço">
     <span class="ck-duo"><label class="ck"><input type="checkbox" id="p-g-${p.id}" data-p="${i}" data-k="churras" ${p.churras ? "checked" : ""}>Vai p/ brasa</label><label class="ck"><input type="checkbox" id="p-k-${p.id}" data-p="${i}" data-k="coz" ${p.coz ? "checked" : ""}>Vai p/ cozinha</label></span>
     <label class="ck"><input type="checkbox" id="p-e-${p.id}" data-p="${i}" data-k="controla" ${p.controla ? "checked" : ""}>Controlar</label>
     <input id="p-m-${p.id}" data-p="${i}" data-k="minimo" value="${esc(String(p.minimo ?? 0).replace(".", ","))}" inputmode="decimal" aria-label="Estoque mínimo" ${p.controla ? "" : "disabled"}>
     <button class="x" data-act="rmProd" data-i="${i}" aria-label="Remover ${esc(p.nome)}">×</button></div>`).join("") || `<div class="vazio" style="margin:12px">Nenhum produto ainda.</div>`}
  </div></div>
  <div class="linha" style="margin-top:16px;max-width:520px"><button class="btn" data-act="addProd">+ Adicionar produto</button><button class="btn ouro" data-act="salvarCardapio">Salvar cardápio</button><button class="btn" data-act="cardapioPadrao">Carregar cardápio novo</button></div>
  <p style="color:var(--muted);font-size:13px">Mudanças de preço valem para os próximos pedidos. O que já foi lançado mantém o preço da hora.</p>`;
}

function viewConfig() {
  const c = cfg(); const l = licenca(); const sup = M.suporte || {};
  if (!S.aj) S.aj = { nome: c.nome || "", numMesas: c.numMesas, numFichas: c.numFichas, taxaServico: String(c.taxaServico || 0).replace(".", ","), inicioNoite: String(inicioNoite()) };
  const a = S.aj;
  const licTxt = l.modo === "licenca" ? `Ativa até <b>${dataBR(l.validade)}</b>` : l.modo === "teste" ? `Período de teste até <b>${dataBR(l.validade)}</b> · ${l.dias} dia(s)` : `<b style="color:var(--perigo)">Vencida</b>${l.validade ? " em " + dataBR(l.validade) : ""}`;
  const codigo = (S.usuario && S.usuario.uid || "").slice(0, 8).toUpperCase();
  let pixHtml = "";
  if (sup.chavePix && window.Pix) {
    const valor = l.preco || +sup.valor || 0;
    const copia = window.Pix.payloadPix({ chave: sup.chavePix, nome: sup.nome, cidade: sup.cidade, valor, txid: "ME" + codigo, descricao: "Mestre Espetinho " + codigo });
    pixHtml = `<div class="pix"><h4>Pagar a mensalidade com Pix</h4><div class="pix-qr">${window.Pix.qrSvg(copia, 240)}</div>
      ${valor ? `<p class="pix-valor num">${brl(valor)}</p>` : ""}
      <p style="font-size:13px">Abra o app do banco, escolha <b>Pix > Ler QR Code</b>. Ou use o Pix copia e cola:</p>
      <div class="codigo" style="font-size:11px;letter-spacing:0;word-break:break-all;font-weight:600"><span id="pixCopia">${esc(copia)}</span><button class="btn peq" data-act="copiar" data-alvo="pixCopia">Copiar</button></div>
      <p style="font-size:13px">Depois de pagar, mande o comprovante e o código <b>${codigo}</b>${sup.whatsapp ? ` no WhatsApp <b class="num" style="user-select:all">${esc(sup.whatsapp)}</b>` : ""}. A licença é renovada pela nuvem, sem precisar digitar nada.</p></div>`;
  }
  return `<div class="ajustes">
  <section class="cartao bloco"><h3>Espetinho</h3>
    <div class="logo-prev"><div class="circ">${S.logo ? `<img src="${S.logo}" alt="Logo atual">` : "Sem logo"}</div>
      <div class="linha"><label class="btn arquivo">${S.logo ? "Trocar logo" : "Enviar logo"}<input type="file" id="logoArq" accept="image/png,image/jpeg,image/webp"></label>
      ${S.logo ? `<button class="btn limpo" data-act="removerLogo">Remover</button>` : ""}</div></div>
    <label class="campo">Nome do espetinho (aparece no cupom e no livro caixa)<input id="aj-nome" data-aj="nome" value="${esc(a.nome)}" placeholder="Ex.: Espetinho do Zé"></label>
    <div class="dupla"><label class="campo">Mesas no salão<input id="aj-mesas" data-aj="numMesas" type="number" min="0" max="200" value="${esc(a.numMesas)}"></label>
    <label class="campo">Comandas de balcão / viagem<input id="aj-fichas" data-aj="numFichas" type="number" min="0" max="500" value="${esc(a.numFichas)}"></label></div>
    <label class="campo">Taxa de serviço (%)<input id="aj-taxa" data-aj="taxaServico" inputmode="decimal" value="${esc(a.taxaServico)}" placeholder="0">
      <small>Use 0 para não cobrar. Com taxa, o caixa escolhe na hora de fechar se cobra (vem marcada nas mesas).</small></label>
    <label class="campo">Turno da noite começa às (hora)<input id="aj-noite" data-aj="inicioNoite" type="number" min="6" max="23" value="${esc(a.inicioNoite)}">
      <small>Ex.: 17 = contas fechadas a partir das 17h contam na noite. A noite vai até ${VIRADA}h da madrugada.</small></label>
    <button class="btn ouro" data-act="salvarAjustes">Salvar</button></section>

  <section class="cartao bloco"><h3>Licença</h3>
    <p>${licTxt}</p>
    <label class="campo">Código desta conta<div class="codigo"><span id="codConta">${esc(codigo)}</span><button class="btn peq" data-act="copiar" data-alvo="codConta">Copiar</button></div></label>
    ${pixHtml}</section>

  <section class="cartao bloco"><h3>Celulares do espetinho</h3>
    <p>Em cada celular, abra o endereço abaixo, entre com o <b>mesmo e-mail e senha</b> e escolha se ele é atendente, churrasqueira, cozinha ou caixa. Não precisa de computador ligado.</p>
    <span class="endereco">${esc(location.href.split("#")[0].split("?")[0])}</span>
    <p><b>iPhone:</b> abra no Safari, toque em Compartilhar e em "Adicionar à Tela de Início".<br><b>Android:</b> no Chrome, toque nos três pontinhos e em "Instalar app" ou "Adicionar à tela inicial".</p>
    <p>Sem internet, o celular continua lançando e mandando para a churrasqueira assim que a internet voltar. Para os celulares conversarem entre si na hora, todos precisam estar com internet (Wi-Fi ou 4G).</p></section>

  <section class="cartao bloco"><h3>PIN do caixa</h3>
    <p>O PIN protege o fechamento de contas, o caixa, o estoque e os ajustes. Os celulares dos atendentes, da churrasqueira e da cozinha não pedem PIN.</p>
    <div class="linha"><button class="btn" data-act="novoPin">Trocar o PIN</button><button class="btn" data-act="bloquear">Bloquear o caixa agora</button></div></section>

  <section class="cartao bloco"><h3>Cópia dos dados</h3>
    <p>As vendas ficam guardadas na nuvem. Se quiser uma cópia no aparelho, baixe aqui (precisa de internet).</p>
    <div class="linha"><button class="btn" data-act="livroMes">Livro caixa do mês (Excel)</button><button class="btn" data-act="copiaDados">Baixar cópia completa</button></div></section>

  <section class="cartao bloco"><h3>Este aparelho</h3>
    <p>Conta: <b>${esc(S.usuario && S.usuario.email || "")}</b>${banco && banco.demo ? " (os dados ficam só neste aparelho)" : ""}<br>Versão ${VERSAO}</p>
    <div class="linha"><button class="btn" data-act="trocarPapel">Trocar função</button><button class="btn limpo" data-act="sairConta">Sair da conta</button></div>
    ${banco && banco.demo ? `<button class="btn perigo" data-act="zerarDemo">Apagar os dados da demonstração</button>` : ""}</section>
  </div>`;
}

function viewPeso(p) {
  const g = parseInt(S.peso.g || "0", 10);
  const valor = Math.round(p.preco * g / 1000 * 100) / 100;
  return `<div class="peso"><p class="rotulo">Peso de ${esc(p.nome)} · ${brl(p.preco)} o quilo</p>
    <div class="visor"><div><small>Peso</small><span class="g num">${g.toLocaleString("pt-BR")}<i>g</i></span></div><div class="r"><small>Valor</small><b class="num">${brl(valor)}</b></div></div>
    <div class="atalhos">${[100, 250, 500, 1000].map(v => `<button data-act="pesoSet" data-g="${v}">${v >= 1000 ? v / 1000 + " kg" : v + " g"}</button>`).join("")}</div>
    <div class="teclado">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => `<button data-act="tecla" data-k="${n}">${n}</button>`).join("")}
      <button data-act="tecla" data-k="C" aria-label="Limpar">C</button><button data-act="tecla" data-k="0">0</button><button data-act="tecla" data-k="<" aria-label="Apagar">⌫</button></div>
    <div class="linha"><button class="btn" data-act="pesoCancelar">Voltar</button><button class="btn ouro" data-act="pesoOk" ${g > 0 ? "" : "disabled"}>Lançar ${g > 0 ? gTxt(g / 1000) : ""}</button></div></div>`;
}

function painel() {
  if (!S.open) return "";
  const key = S.open; const [tipo, n] = key.split("-"); const c0 = S.abertas[key]; const its = itensDe(c0); const c = its.length ? c0 : null; const tot = totalDe(c);
  const prods = cfg().produtos || []; const cats = ["Todas", ...new Set(prods.map(p => p.cat || "Outros"))];
  const q = S.q.trim().toLowerCase(); const lista = prods.filter(p => (S.cat === "Todas" || (p.cat || "Outros") === S.cat) && (!q || p.nome.toLowerCase().includes(q)));
  const st = !c ? "livre" : c.status; const bloqueado = !licenca().ativo;
  const pesoP = S.peso && prod(S.peso.pid);
  let pe;
  if (S.closing) {
    const cl = S.closing; const rec = num(cl.recebido);
    const pct = cfg().taxaServico || 0; const taxa = cl.taxa && pct > 0 ? Math.round(tot * pct) / 100 : 0; const totF = Math.round((tot + taxa) * 100) / 100;
    const pes = Math.max(1, parseInt(cl.pessoas) || 1);
    pe = `${pct > 0 ? `<label class="ck-taxa"><input type="checkbox" id="taxaCk" ${cl.taxa ? "checked" : ""}> Cobrar taxa de serviço (${String(pct).replace(".", ",")}%)${taxa ? ` <b class="num">+ ${brl(taxa)}</b>` : ""}</label>` : ""}
    <div class="total"><span>Total a pagar</span><b class="num">${brl(totF)}</b></div>
    <div class="dividir"><span>Dividir a conta</span><div class="qtd"><button data-act="pesMenos" aria-label="Menos pessoas">−</button><span class="num">${pes} ${pes === 1 ? "pessoa" : "pessoas"}</span><button data-act="pesMais" aria-label="Mais pessoas">+</button></div>${pes > 1 ? `<b class="num">${brl(totF / pes)} cada</b>` : ""}</div>
    <div class="pag">${PAGAMENTOS.map(p => `<button data-act="pag" data-p="${p}" aria-pressed="${cl.pag === p}">${p}</button>`).join("")}</div>
    ${cl.pag === "Dinheiro" ? `<label class="campo">Valor recebido (opcional)<input id="recebido" inputmode="decimal" value="${esc(cl.recebido || "")}" placeholder="${totF.toFixed(2).replace(".", ",")}"></label>
      ${rec > totF ? `<div class="troco">Troco: <b class="num" style="color:var(--ok);font-size:20px">${brl(rec - totF)}</b></div>` : ""}` : ""}
    <div class="linha"><button class="btn" data-act="voltar">Voltar</button><button class="btn ouro" data-act="finalizar" ${cl.pag ? "" : "disabled"}>Confirmar pagamento</button></div>`;
  } else if (S.confirmCancel) {
    pe = `<div class="aviso perigo" style="margin:0"><span>Cancelar ${tipo === "mesa" ? "a mesa" : "o balcão"} ${n}? Os itens serão apagados, voltam para o estoque e nada entra no caixa.</span></div>
    <div class="linha"><button class="btn" data-act="naoCancelar">Manter</button><button class="btn perigo" data-act="simCancelar">Sim, cancelar</button></div>`;
  } else {
    pe = `<div class="total"><span>Total</span><b class="num">${brl(tot)}</b></div>
    ${!ehCaixa() ? (c ? `<div class="linha"><button class="btn conta" data-act="conta">${c.status === "conta" ? "Desfazer pedido de conta" : "Pedir conta"}</button></div><p style="color:var(--muted);margin:0;font-size:13px">O fechamento da conta é feito no caixa.</p>` : `<p style="color:var(--muted);margin:0;font-size:13px">Toque nos produtos para abrir a comanda.</p>`)
      : c ? `<div class="linha"><button class="btn conta" data-act="conta">${c.status === "conta" ? "Desfazer pedido de conta" : "Pedir conta"}</button><button class="btn ouro" data-act="fecharConta">Fechar conta</button></div>
      <div class="linha"><button class="btn limpo" data-act="printPrevia">Imprimir prévia</button><button class="btn limpo" data-act="cancelar">Cancelar comanda</button></div>`
      : `<p style="color:var(--muted);margin:0">Toque nos produtos para abrir a comanda.</p>`}`;
  }
  return `<div class="veu" data-act="fechar"></div>
  <section class="painel" role="dialog" aria-label="${nomeTipo(tipo)} ${n}">
   <div class="p-topo"><h2>${nomeTipo(tipo)} ${n}</h2><span class="est ${st}">${st === "livre" ? "Livre" : st === "conta" ? "Pediu a conta" : "Aberta"}</span>
    ${c ? `<span style="color:var(--muted);font-size:13px" class="num">desde ${hora(c.abertaEm)}</span>` : ""}<button class="fechar" data-act="fechar" aria-label="Fechar">×</button></div>
   <div class="p-corpo">
    ${pesoP ? `<div class="peso-resumo"><span>${its.length} ${its.length === 1 ? "item" : "itens"} na comanda</span><span>Total atual <b class="num">${brl(tot)}</b></span></div>` : `<div><p class="rotulo">Pedido</p>${its.length ? `<div class="itens">${its.map(i => `<div class="item"><div class="nm"><b>${esc(i.nome)}</b>${i.ch ? (pendente(i) > 0 ? `<span class="st-brasa">Na brasa${i.qtd > 1 ? " " + pendente(i) : ""}</span>` : `<span class="st-pronto">Pronto</span>`) : ""}${i.kz ? (pendenteCoz(i) > 0 ? `<span class="st-brasa">Na cozinha${i.qtd > 1 ? " " + pendenteCoz(i) : ""}</span>` : `<span class="st-pronto">Pronto na cozinha</span>`) : ""}
      ${S.editObs === i.id ? `<span class="obs-edit"><input id="obsEdit" value="${esc(S.obsEditVal ?? i.obs ?? "")}" maxlength="60" placeholder="Ex.: ao ponto, sem sal"><button class="btn peq ouro" data-act="obsSalvar" data-id="${i.id}">OK</button></span>`
        : i.obs ? `<button class="obs" data-act="obsEditar" data-id="${i.id}">${esc(i.obs)}</button>` : i.ch || i.kz ? `<button class="obs vazia" data-act="obsEditar" data-id="${i.id}">+ observação</button>` : ""}
      <small class="num">${i.un === "kg" ? brl(i.preco) + "/kg" : brl(i.preco) + " cada"} · ${hora(i.t)}</small></div>
      ${i.un === "kg" ? `<div class="qtd"><span class="peso-tag num">${gTxt(i.qtd)}</span><button data-act="remover" data-id="${i.id}" aria-label="Remover">×</button></div>`
        : `<div class="qtd"><button data-act="menos" data-id="${i.id}" aria-label="Diminuir">−</button><span class="num">${i.qtd}</span><button data-act="mais" data-id="${i.id}" aria-label="Aumentar" ${bloqueado ? "disabled" : ""}>+</button></div>`}
      <b class="num">${brl(totalItem(i))}</b></div>`).join("")}</div>` : `<div class="vazio">Comanda vazia. Escolha um produto abaixo.</div>`}</div>`}
    ${S.closing || S.confirmCancel ? "" : bloqueado ? `<div class="aviso perigo" style="margin:0"><span>Licença vencida: não é possível lançar novos produtos.</span></div>`
      : pesoP ? viewPeso(pesoP) : S.sabor && prod(S.sabor) ? viewSabor(prod(S.sabor)) : `<div><p class="rotulo">Lançar produto</p>
     <div class="ponto"><span>Ponto / observação (espetos, porções e jantinhas):</span>${["", ...PONTOS].map(pt => `<button data-act="ponto" data-p="${pt}" aria-pressed="${S.ponto === pt}">${pt || "Normal"}</button>`).join("")}
       <input id="obsNova" value="${esc(S.obs)}" maxlength="40" placeholder="Obs. (ex.: sem vinagrete, sem cebola)" autocomplete="off"></div>
     <input class="busca" id="busca" type="search" placeholder="Buscar produto…" value="${esc(S.q)}" autocomplete="off">
     <div class="abas">${cats.map(ct => `<button data-act="cat" data-c="${esc(ct)}" aria-pressed="${S.cat === ct}">${esc(ct)}</button>`).join("")}</div>
     <div class="prods">${lista.map(p => `<button class="prod${p.churras ? " brasa" : ""}" data-act="add" data-pid="${esc(p.id)}">${p.unidade === "kg" ? `<svg class="kg"><use href="#i-balanca"/></svg>` : p.churras ? `<svg class="kg"><use href="#i-fogo"/></svg>` : ""}<b>${esc(p.nome)}</b><span class="num">${saboresDe(p).length ? "a partir de " + brl(Math.min(...saboresDe(p).map(x => x.preco))) : brl(+p.preco) + (p.unidade === "kg" ? "/kg" : "")}</span></button>`).join("") || `<div class="vazio" style="grid-column:1/-1">${prods.length ? "Nenhum produto encontrado." : "Cadastre os produtos no Cardápio."}</div>`}</div></div>`}
   </div>
   ${pesoP ? "" : `<div class="p-pe">${pe}</div>`}</section>`;
}

/* ---------- desenhar ---------- */
function telaCheia(html) {
  document.body.classList.add("bloqueado");
  const root = document.getElementById("loginRoot");
  const ae = document.activeElement, aid = ae && ae.id, sel = aid && ae.selectionStart != null ? [ae.selectionStart, ae.selectionEnd] : null;
  root.innerHTML = html;
  if (aid) { const el = document.getElementById(aid); if (el) { el.focus(); if (sel) try { el.setSelectionRange(sel[0], sel[1]) } catch (e) { } } }
}
function render() {
  if (!banco) return;
  if (!S.usuario) return telaCheia(telaLogin());
  if (!S.lojaPronta) return telaCheia(`<div class="login-fundo"><div class="login cartao"><svg class="login-marca" viewBox="0 0 48 48"><use href="#i-trigo"/></svg><h2>Mestre Espetinho</h2><p>${S.err ? esc(S.err) : "Abrindo os dados do espetinho…"}</p>${S.err ? `<button class="btn limpo bloco" data-act="sairConta">Sair da conta</button>` : ""}</div></div>`);
  if (!S.papel) return telaCheia(telaPapel());
  if (S.papel === "caixa" && !S.caixaLiberado) return telaCheia(telaPin());
  document.body.classList.remove("bloqueado");
  document.getElementById("loginRoot").innerHTML = "";
  document.documentElement.dataset.modo = modo();
  const ae = document.activeElement; const aid = ae && ae.id; const sel = aid && ae.selectionStart != null ? [ae.selectionStart, ae.selectionEnd] : null;
  if (CHURRAS()) S.view = "grelha";
  else if (COZ()) S.view = "cozinha";
  else if (!ehCaixa() && !["mesas", "fichas", "grelha"].includes(S.view)) S.view = "mesas";
  document.querySelectorAll(".menu button").forEach(b => b.setAttribute("aria-current", b.dataset.v === S.view));
  const ab = Object.values(S.abertas).filter(c => itensDe(c).length);
  document.getElementById("bMesas").textContent = ab.filter(c => c.tipo === "mesa").length || "";
  document.getElementById("bFichas").textContent = ab.filter(c => c.tipo === "ficha").length || "";
  const nFila = filaChurrasqueira().reduce((s, g) => s + g.qtd, 0);
  document.getElementById("bGrelha").textContent = nFila || "";
  avisarSom(nFila);
  const nCoz = filaCozinha().reduce((s, g) => s + g.qtd, 0);
  const bc = document.getElementById("bCozinha"); if (bc) bc.textContent = nCoz || "";
  avisarSomCoz(nCoz);
  const baixos = (cfg().produtos || []).filter(p => p.controla && situacao(p).cls !== "ok").length;
  document.getElementById("bEstoque").textContent = baixos || "";
  document.getElementById("titulo").textContent = TITULOS[S.view];
  const sub = { mesas: `${cfg().numMesas} mesas`, fichas: `${cfg().numFichas} comandas de balcão`, grelha: "Pedidos que vão para a brasa", cozinha: "Porções e jantinhas para preparar", caixa: dataBR(S.dia), estoque: "Atualizado a cada pedido", cardapio: `${(cfg().produtos || []).length} produtos`, config: "Espetinho, licença e celulares" };
  document.getElementById("subtitulo").textContent = CHURRAS() ? "Toque em Pronto quando o espeto sair da brasa" : COZ() ? "Toque em Pronto e o garçom é avisado no celular" : !ehCaixa() ? "Modo atendente" : sub[S.view];
  const l = licenca(); const pill = document.getElementById("licPill");
  pill.className = "lic" + (l.ativo ? "" : " alerta"); pill.innerHTML = l.modo === "licenca" ? `<b>Licença ativa</b>até ${dataBR(l.validade)}` : l.modo === "teste" ? `<b>Período de teste</b>${l.dias} dia(s) restante(s)` : `<b>Licença vencida</b>Fale com o suporte`;
  sincronia();
  document.getElementById("faixa").innerHTML = (banco.demo && ehCaixa() ? `<div class="aviso amarelo"><span><b>Modo demonstração:</b> os dados ficam só neste aparelho. Para usar em vários celulares, configure o Firebase.</span></div>` : "") + faixaLicenca() + faixaAvisos();
  let h = "";
  if (S.err) h += `<div class="aviso perigo"><span>${esc(S.err)}</span></div>`;
  h += ({ mesas: () => viewGrade("mesa"), fichas: () => viewGrade("ficha"), grelha: viewGrelha, cozinha: viewCozinha, caixa: viewCaixa, estoque: viewEstoque, cardapio: viewCardapio, config: viewConfig })[S.view]();
  document.getElementById("app").innerHTML = h;
  document.getElementById("panelRoot").innerHTML = painel();
  document.body.style.overflow = S.open ? "hidden" : "";
  if (aid) { const el = document.getElementById(aid); if (el) { el.focus(); if (sel) try { el.setSelectionRange(sel[0], sel[1]) } catch (e) { } } }
}
function sincronia() {
  const d = document.getElementById("dot"), t = document.getElementById("syncTxt"), tt = document.getElementById("netTopo");
  let cls, txt;
  if (banco.demo) { cls = "on"; txt = "Demonstração · só neste aparelho" }
  else if (!S.online) { cls = "off"; txt = "Sem internet · salvando no aparelho" }
  else if (S.pendente) { cls = "esp"; txt = "Enviando para a nuvem…" }
  else { cls = "on"; txt = "Na nuvem · tudo sincronizado" }
  d.className = "dot " + cls; t.textContent = txt;
  tt.className = "net " + cls; tt.textContent = !S.online && !banco.demo ? "Sem internet" : ""; tt.hidden = S.online || banco.demo;
}

/* ---------- eventos ---------- */
document.addEventListener("click", async e => {
  const b = e.target.closest("[data-act]"); if (!b) return; const a = b.dataset.act;
  const adm = ehCaixa();
  switch (a) {
    case "view": S.view = b.dataset.v; S.draft = null; S.aj = null; S.estForm = null;
      if (S.view === "caixa") ouvirDia(); if (S.view === "estoque") carregarMovs();
      render(); window.scrollTo(0, 0); break;
    case "abrir": S.open = b.dataset.k; render(); break;
    case "fechar": fecharPainel(); break;
    case "add": { const p = prod(b.dataset.pid); if (p) lancar(p); break }
    case "mais": mudarQtd(S.open, b.dataset.id, 1); break;
    case "menos": mudarQtd(S.open, b.dataset.id, -1); break;
    case "remover": removerItem(S.open, b.dataset.id); break;
    case "cat": S.cat = b.dataset.c; render(); break;
    case "tecla": { let g = S.peso.g || ""; const k = b.dataset.k; if (k === "C") g = ""; else if (k === "<") g = g.slice(0, -1); else if (g.length < 5) g = (g + k).replace(/^0+/, ""); S.peso.g = g; render(); break }
    case "pesoSet": S.peso.g = b.dataset.g; render(); break;
    case "sabor": lancarSabor(+b.dataset.i); break;
    case "saborCancelar": S.sabor = null; render(); break;
    case "pesoCancelar": S.peso = null; render(); break;
    case "pesoOk": lancarPeso(); break;
    case "conta": { const c = S.abertas[S.open]; if (c) gravar([{ op: "set", p: "abertas/" + S.open, d: { ...baseComanda(S.open), status: c.status === "conta" ? "aberta" : "conta" } }]); break }
    case "fecharConta": if (adm) { S.closing = { pag: "", recebido: "", taxa: (cfg().taxaServico || 0) > 0 && S.open.startsWith("mesa-"), pessoas: 1 }; render() } break;
    case "pesMais": S.closing.pessoas = Math.min(50, (S.closing.pessoas || 1) + 1); render(); break;
    case "pesMenos": S.closing.pessoas = Math.max(1, (S.closing.pessoas || 1) - 1); render(); break;
    case "pag": S.closing.pag = b.dataset.p; render(); break;
    case "voltar": S.closing = null; render(); break;
    case "finalizar": if (adm) fecharConta(); break;
    case "cancelar": if (adm) { S.confirmCancel = true; render() } break;
    case "naoCancelar": S.confirmCancel = false; render(); break;
    case "simCancelar": if (adm) { const key = S.open; fecharPainel(); cancelarComanda(key) } break;
    case "ponto": S.ponto = b.dataset.p; render(); break;
    case "obsEditar": S.editObs = b.dataset.id; S.obsEditVal = undefined; render(); { const el = document.getElementById("obsEdit"); if (el) { el.focus(); el.select() } } break;
    case "obsSalvar": { const v = (document.getElementById("obsEdit")?.value || "").replace(/\s+/g, " ").trim().slice(0, 60); const id = b.dataset.id; S.editObs = null; S.obsEditVal = undefined;
      gravar([{ op: "set", p: "abertas/" + S.open, d: { itens: { [id]: { obs: v } } } }]); render(); break }
    case "pronto": marcarPronto(b.dataset.k, b.dataset.id); break;
    case "prontoTudo": marcarPronto(b.dataset.k); toast(b.dataset.nome + " pronta"); break;
    case "prontoCoz": marcarProntoCoz(b.dataset.k, b.dataset.id); break;
    case "prontoCozTudo": marcarProntoCoz(b.dataset.k); toast(b.dataset.nome + ": tudo pronto"); break;
    case "okAviso": S.avisos.splice(+b.dataset.n, 1); render(); break;
    case "som": S.somLigado = !S.somLigado; guardar("me_som", S.somLigado ? "1" : "0"); if (S.somLigado) bip(); render(); break;
    case "printPrevia": { const c = S.abertas[S.open]; if (c) imprimir({ ...baseComanda(S.open), itens: itensDe(c), total: totalDe(c), fechadaEm: Date.now() }); break }
    case "printUlt": if (S.ultimo) imprimir(S.ultimo); break;
    case "limparUlt": S.ultimo = null; render(); break;
    case "printF": imprimir(S.fechadas[+b.dataset.i]); break;
    case "livroDia": { const regs = S.turno === "todos" ? S.fechadas : S.fechadas.filter(x => turnoDe(x) === S.turno); const suf = S.turno === "todos" ? "" : "-" + S.turno;
      baixar(`livro-caixa-${S.dia}${suf}.csv`, livroCaixa(regs, `${cfg().nome || "Espetinho"} - Livro caixa de ${dataBR(S.dia)}${S.turno === "todos" ? "" : " - " + TURNO_NOME[S.turno]}`), "text/csv;charset=utf-8"); break }
    case "turno": S.turno = b.dataset.t; render(); break;
    case "printTurno": imprimirTurno(S.turno === "todos" ? S.fechadas : S.fechadas.filter(x => turnoDe(x) === S.turno)); break;
    case "livroMes": baixarLivroMes(); break;
    case "copiaDados": baixarCopia(); break;
    case "estAbrir": S.estForm = { pid: b.dataset.pid, tipo: b.dataset.t, v: "" }; render(); document.getElementById("estQtd")?.focus(); break;
    case "estCancelar": S.estForm = null; render(); break;
    case "estSalvar": salvarEstoque(); break;
    case "cardapioPadrao": S.draft = CARDAPIO_INICIAL.map(p => ({ ...p })); render(); toast("Cardápio novo carregado. Confira e toque em Salvar cardápio."); break;
    case "addProd": S.draft.push({ id: uid(), nome: "", preco: "", unidade: "un", cat: S.draft.at(-1)?.cat || "", churras: S.draft.at(-1)?.cat === "Espetos", controla: false, minimo: 0 }); render(); document.getElementById("p-n-" + S.draft.at(-1).id)?.focus(); break;
    case "rmProd": S.draft.splice(+b.dataset.i, 1); render(); break;
    case "salvarCardapio": salvarCardapio(); break;
    case "salvarAjustes": salvarAjustes(); break;
    case "removerLogo": gravar([{ op: "delete", p: "dados/logo" }], "Logo removido"); break;
    case "copiar": { const el = document.getElementById(b.dataset.alvo); const t = el ? el.textContent : ""; try { await navigator.clipboard.writeText(t); toast("Copiado") } catch (er) { const r = document.createRange(); r.selectNodeContents(el); getSelection().removeAllRanges(); getSelection().addRange(r); toast("Selecionado. Use copiar.") } break }
    // entrada
    case "lgModo": Object.assign(S.login, { modo: b.dataset.m, erro: "", ok: "" }); render(); break;
    case "papel": S.papel = b.dataset.p; guardar("me_papel", S.papel); S.caixaLiberado = S.papel === "caixa" && caixaJaLiberado(); S.view = S.papel === "churrasqueira" ? "grelha" : S.papel === "cozinha" ? "cozinha" : "mesas"; S.open = null; render(); break;
    case "trocarPapel": S.papel = ""; guardar("me_papel", null); S.caixaLiberado = false; guardar("me_caixa_ate", null); S.open = null; render(); break;
    case "pinTecla": { const P = S.pin; const k = b.dataset.k; const campo = P.etapa === 1 ? "v" : "v2"; let v = P[campo]; if (k === "C") v = ""; else if (k === "<") v = v.slice(0, -1); else if (v.length < 6) v += k; P[campo] = v; P.erro = ""; render(); break }
    case "pinOk": confirmarPin(); break;
    case "novoPin": if (adm) { gravar([{ op: "set", p: "", d: { pin: DEL } }]); S.caixaLiberado = false; guardar("me_caixa_ate", null); S.pin = { v: "", v2: "", etapa: 1, erro: "" }; toast("Crie o PIN novo") } break;
    case "bloquear": bloquearCaixa(); break;
    case "sairConta": guardar("me_papel", null); guardar("me_caixa_ate", null); S.papel = ""; S.caixaLiberado = false; pararOuvir(); criarLoja.feito = false; await banco.sair(); render(); break;
    case "zerarDemo": if (confirm("Apagar todos os pedidos, vendas e cadastros da demonstração?")) { banco.apagarTudo(); criarLoja.feito = false; location.reload() } break;
  }
});
async function carregarMovs() { try { S.movs = (await banco.lerColecao("movimentos", null)).sort((a, b) => b.t - a.t).slice(0, 200); render() } catch (e) { } }
function salvarEstoque() {
  const f = S.estForm; if (!f || f.v === "") { toast("Digite a quantidade."); return }
  const p = prod(f.pid); const q = num(f.v);
  if (!p || !isFinite(q) || q < 0) { toast("Quantidade inválida"); return }
  const antes = S.estoque[p.id] || 0; const depois = arred(f.tipo === "ajuste" ? q : antes + q);
  gravar([{ op: "set", p: "dados/estoque", d: { [p.id]: f.tipo === "ajuste" ? q : INC(q) } },
    { op: "set", p: "movimentos/" + uid(), d: { t: Date.now(), pid: p.id, nome: p.nome, un: p.unidade, tipo: f.tipo === "ajuste" ? "ajuste" : "entrada", qtd: q, antes, depois } }],
    f.tipo === "ajuste" ? "Contagem ajustada" : "Entrada registrada");
  S.estForm = null; setTimeout(carregarMovs, 300); render();
}
function salvarCardapio() {
  const produtos = S.draft.filter(p => p && String(p.nome || "").trim()).map(p => ({
    id: String(p.id || uid()), nome: String(p.nome).trim().slice(0, 80), preco: Math.max(0, num(p.preco) || 0),
    unidade: p.unidade === "kg" ? "kg" : "un", cat: String(p.cat || "Outros").trim().slice(0, 40) || "Outros",
    controla: !!p.controla, churras: !!p.churras, coz: !!p.coz, sabores: String(p.sabores || "").trim().slice(0, 500), minimo: Math.max(0, num(p.minimo) || 0),
  }));
  gravar([{ op: "set", p: "", d: { config: { produtos } } }], "Cardápio salvo"); S.draft = null; render();
}
function salvarAjustes() {
  const a = S.aj;
  gravar([{ op: "set", p: "", d: { config: {
    nome: String(a.nome || "").slice(0, 80),
    numMesas: Math.min(200, Math.max(0, parseInt(a.numMesas) || 0)), numFichas: Math.min(500, Math.max(0, parseInt(a.numFichas) || 0)),
    taxaServico: Math.min(30, Math.max(0, num(a.taxaServico) || 0)),
    inicioNoite: Math.min(23, Math.max(6, parseInt(a.inicioNoite) || 17)),
  } } }], "Ajustes salvos");
  S.aj = null; render();
}
async function enviarLogin() {
  const L = S.login; L.erro = ""; L.ok = "";
  const email = L.email.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { L.erro = "Digite um e-mail válido."; render(); return }
  if (L.modo === "criar" && L.senha !== L.senha2) { L.erro = "As duas senhas não são iguais."; render(); return }
  if (L.modo !== "esqueci" && L.senha.length < 6) { L.erro = "A senha precisa ter pelo menos 6 caracteres."; render(); return }
  L.ocupado = true; render();
  try {
    if (L.modo === "entrar") await banco.entrar(email, L.senha);
    else if (L.modo === "criar") await banco.criarConta(email, L.senha);
    else { await banco.redefinirSenha(email); L.ok = "Enviamos um e-mail para " + email + " com o link para criar a senha nova. Confira também o spam."; L.modo = "entrar" }
    L.senha = L.senha2 = "";
  } catch (e) {
    const c = e.code || "";
    L.erro = /invalid-credential|wrong-password|user-not-found|invalid-login/.test(c) ? "E-mail ou senha incorretos."
      : /email-already-in-use/.test(c) ? "Este e-mail já tem conta. Use Entrar."
      : /network/.test(c) ? "Sem internet. Para entrar pela primeira vez neste celular precisa de internet."
      : /too-many-requests/.test(c) ? "Muitas tentativas. Espere alguns minutos."
      : /weak-password/.test(c) ? "Senha fraca. Use pelo menos 6 caracteres."
      : "Não foi possível: " + (e.message || c);
  }
  L.ocupado = false; render();
}
document.addEventListener("input", e => {
  const t = e.target;
  if (t.id === "lgEmail") { S.login.email = t.value; return }
  if (t.id === "lgSenha") { S.login.senha = t.value; return }
  if (t.id === "lgSenha2") { S.login.senha2 = t.value; return }
  if (t.id === "busca") { S.q = t.value; render() }
  else if (t.id === "recebido") { S.closing.recebido = t.value; render() }
  else if (t.id === "taxaCk") { S.closing.taxa = t.checked; render() }
  else if (t.id === "obsNova") { S.obs = t.value }
  else if (t.id === "obsEdit") { S.obsEditVal = t.value }
  else if (t.id === "estQtd") { S.estForm.v = t.value }
  else if (t.dataset.aj && S.aj) S.aj[t.dataset.aj] = t.value;
  else if (t.dataset.p != null && S.draft) {
    const p = S.draft[+t.dataset.p]; const k = t.dataset.k;
    p[k] = t.type === "checkbox" ? t.checked : t.value;
    if (k === "controla" || k === "unidade") render();
  }
});
document.addEventListener("change", e => {
  if (e.target.id === "logoArq") { enviarLogo(e.target.files[0]); e.target.value = ""; return }
  if (e.target.id === "dia" && e.target.value) { S.dia = e.target.value; ouvirDia(); render() }
});
document.addEventListener("submit", e => { if (e.target.id === "formLogin") { e.preventDefault(); enviarLogin() } });
document.addEventListener("keydown", e => {
  const campo = e.target && e.target.matches && e.target.matches("input,textarea");
  if (S.papel === "caixa" && !S.caixaLiberado && S.usuario && !campo) {
    if (/^[0-9]$/.test(e.key)) { const P = S.pin, k = P.etapa === 1 ? "v" : "v2"; if (P[k].length < 6) P[k] += e.key; render(); return }
    if (e.key === "Backspace") { const P = S.pin, k = P.etapa === 1 ? "v" : "v2"; P[k] = P[k].slice(0, -1); render(); return }
    if (e.key === "Enter") { confirmarPin(); return }
  }
  if (S.peso && S.open && !campo) {
    if (/^[0-9]$/.test(e.key)) { if ((S.peso.g || "").length < 5) S.peso.g = ((S.peso.g || "") + e.key).replace(/^0+/, ""); render(); e.preventDefault(); return }
    if (e.key === "Backspace") { S.peso.g = (S.peso.g || "").slice(0, -1); render(); e.preventDefault(); return }
    if (e.key === "Enter") { lancarPeso(); e.preventDefault(); return }
  }
  if (e.key === "Enter" && e.target.id === "obsEdit") document.querySelector('[data-act="obsSalvar"]')?.click();
  if (e.key === "Enter" && e.target.id === "estQtd") salvarEstoque();
  if (e.key === "Escape") { if (S.editObs) { S.editObs = null; render() } else if (S.peso) { S.peso = null; render() } else if (S.open) fecharPainel() }
});
window.addEventListener("online", () => { S.online = true; render() });
window.addEventListener("offline", () => { S.online = false; render() });
document.addEventListener("pointerdown", () => { try { somCtx = somCtx || new (window.AudioContext || window.webkitAudioContext)(); somCtx.resume() } catch (e) { } }, { once: true });

function relogio() {
  const d = new Date();
  document.getElementById("relogio").innerHTML = `<b>${d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}</b>${d.toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long" })}`;
}
let diaAtual = diaCaixa();
setInterval(() => {
  relogio();
  if (diaCaixa() !== diaAtual && S.usuario && S.lojaPronta) { diaAtual = diaCaixa(); if (S.dia !== diaAtual) S.dia = diaAtual; ouvirLoja() } // virou o dia
  if (!document.activeElement || document.activeElement === document.body) render();
}, 30000);

/* ---------- instalar como aplicativo ---------- */
let pedidoInstalar = null;
window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); pedidoInstalar = e; document.getElementById("instalar").hidden = false });
document.getElementById("instalar").addEventListener("click", async () => { if (!pedidoInstalar) return; pedidoInstalar.prompt(); await pedidoInstalar.userChoice; pedidoInstalar = null; document.getElementById("instalar").hidden = true });
if ("serviceWorker" in navigator && window.isSecureContext) navigator.serviceWorker.register("./sw.js").catch(() => { });

/* ---------- começar ---------- */
relogio();
(async () => {
  try { banco = await abrirBanco() }
  catch (e) { document.getElementById("loginRoot").innerHTML = `<div class="login-fundo"><div class="login cartao"><h2>Mestre Espetinho</h2><p>Não foi possível abrir. Na primeira vez em cada celular é preciso ter internet.</p><button class="btn ouro bloco" onclick="location.reload()">Tentar de novo</button></div></div>`; return }
  S.caixaLiberado = S.papel === "caixa" && caixaJaLiberado();
  banco.aoMudarUsuario(u => {
    S.usuario = u;
    if (u) { ouvirLoja() } else { pararOuvir(); S.loja = null; S.lojaPronta = false }
    render();
  });
  render();
})();
