/* =====================================================================
   MESTRE ESPETINHO 2.6 — aplicativo (caixa, atendente, churrasqueira, cozinha, bar)
   Não precisa de computador ligado: os dados ficam na nuvem (Firebase)
   e cada celular continua funcionando sem internet.
   Novidades da 2.6 (vindas do Mestre Gastrobar): bar separado, transferir
   e juntar mesas, nome do cliente, desconto, couvert, várias formas de
   pagamento, Pix da conta, happy hour, abertura e fechamento de caixa,
   relatórios. Continua com os turnos do dia e da noite da 2.5.
   ===================================================================== */
import { abrirBanco, INC, DEL } from "./banco.js";

const VERSAO = "2.8";
const NOME_APP = "Mestre Espetinho";
const M = window.MESTRE || {};
const PONTOS = ["Mal passado", "Ao ponto", "Bem passado"];
const FORMAS = ["Dinheiro", "Pix", "Débito", "Crédito"];
const DIA = 86400000;
const CORTE = 5; // o dia do espetinho vira às 5h da manhã (a noite que passa da meia-noite conta no mesmo dia)
const brl = v => (v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const dataISO = (d = new Date()) => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
const diaDe = t => dataISO(new Date(t - CORTE * 3600000));
const hoje = () => diaDe(Date.now());
const somaDias = (iso, n) => { const [a, m, d] = iso.split("-").map(Number); return dataISO(new Date(a, m - 1, d + n)) };
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const hora = t => new Date(t).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
const dataBR = iso => iso ? iso.split("-").reverse().join("/") : "";
const minutos = t => { const m = Math.max(0, Math.round((Date.now() - t) / 60000)); return m < 60 ? m + " min" : Math.floor(m / 60) + "h" + String(m % 60).padStart(2, "0") };
const kgTxt = q => (q || 0).toLocaleString("pt-BR", { minimumFractionDigits: 3, maximumFractionDigits: 3 }) + " kg";
const gTxt = q => Math.round((q || 0) * 1000).toLocaleString("pt-BR") + " g";
const qtdTxt = (q, un) => un === "kg" ? kgTxt(q) : (Math.round(q * 100) / 100).toLocaleString("pt-BR") + " un";
const arred = (v, c = 3) => Math.round(v * 10 ** c) / 10 ** c;
const cent = v => Math.round(v * 100) / 100;
const totalItem = i => cent(i.preco * i.qtd);
const nomeFunc = n => ((((S.loja && S.loja.config) || {}).funcionarios || []).find(f => f.n === +n) || {}).nome || "";
const nomeCom = (tipo, n) => tipo === "func" ? "Funcionário " + (nomeFunc(n) || n) : nomeTipo(tipo) + " " + n;
const nomeTipo = t => t === "func" ? "Funcionário" : t === "mesa" ? "Mesa" : "Balcão";
const num = v => parseFloat(String(v ?? "").replace(/\./g, (m, i, s) => s.includes(",") ? "" : ".").replace(",", "."));
const moedaTxt = v => typeof v === "number" ? v.toFixed(2).replace(".", ",") : String(v ?? "");
const guardar = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v) } catch (e) { } };
const lerLocal = k => { try { return localStorage.getItem(k) } catch (e) { return null } };

/* ---------- turnos do dia e da noite (da 2.5) ---------- */
const inicioNoite = () => { const v = parseInt(S.loja && S.loja.config && S.loja.config.inicioNoite); return v >= 6 && v <= 23 ? v : 17 };
const periodoDe = r => { const h = new Date(r.fechadaEm).getHours(); return h >= inicioNoite() || h < CORTE ? "noite" : "dia" };
const PERIODO_NOME = { todos: "Dia inteiro", dia: "Turno do dia", noite: "Turno da noite" };

/* ---------- setores de preparo ---------- */
const SETORES = {
  churrasqueira: { nome: "Churrasqueira", view: "grelha", icone: "i-fogo", badge: "bGrelha", fazendo: "Na brasa", pronto: "Saiu da brasa", vazio: "Nada na brasa agora", amarelo: 10, vermelho: 20 },
  cozinha: { nome: "Cozinha", view: "cozinha", icone: "i-panela", badge: "bCozinha", fazendo: "Na cozinha", pronto: "Pronto na cozinha", vazio: "Nenhuma porção para preparar", amarelo: 15, vermelho: 25 },
  bar: { nome: "Bar", view: "bar", icone: "i-copo", badge: "bBar", fazendo: "No bar", pronto: "Pronto no bar", vazio: "Nenhum drinque para preparar", amarelo: 6, vermelho: 12 },
};
const SETOR_DA_VIEW = Object.fromEntries(Object.entries(SETORES).map(([k, s]) => [s.view, k]));
/* um item pode ir para dois setores (ex.: jantinha: cozinha monta o prato e churrasqueira assa o espeto) */
const feitoNo = (i, s) => s === i.s ? (i.f || 0) : s === i.s2 ? (i.f2 || 0) : i.qtd;
const pendNo = (i, s) => (i.s === s || i.s2 === s) ? Math.max(0, i.qtd - feitoNo(i, s)) : 0;
const pendente = i => i.s ? Math.max(pendNo(i, i.s), i.s2 ? pendNo(i, i.s2) : 0) : 0;
const DUPLO = "cozinha+churrasqueira";
function setoresDoProd(p) {
  if (!p) return [];
  const st = String(p.setor || "");
  if (st.includes("+")) return st.split("+").filter(k => SETORES[k]);
  // jantinha sempre vai para a cozinha e para a churrasqueira (a não ser que esteja no Bar)
  if (/jantinha/i.test((p.nome || "") + " " + (p.cat || "")) && st !== "bar") return ["cozinha", "churrasqueira"];
  return SETORES[st] ? [st] : [];
}

/* Cardápio de exemplo do espetinho: troque pelo da casa em Cardápio */
const CARDAPIO_INICIAL = [
  ["e01", "Carne (colchão mole)", 12, "Espetos", "churrasqueira", 1, 20], ["e02", "Frango com bacon", 12, "Espetos", "churrasqueira", 1, 20],
  ["e03", "Linguiça", 12, "Espetos", "churrasqueira", 1, 20], ["e04", "Kafta", 12, "Espetos", "churrasqueira", 1, 15],
  ["e05", "Coração", 12, "Espetos", "churrasqueira", 1, 15], ["e06", "Picanha montada", 15, "Espetos", "churrasqueira", 1, 10],
  ["e15", "Queijo coalho", 7, "Espetos", "churrasqueira", 1, 15],
  ["j01", "Jantinha completa c/ espeto de 12", 27, "Jantinhas", "cozinha"], ["p01", "Arroz porção grande", 15, "Porções", "cozinha"],
  ["p03", "Feijão tropeiro porção grande", 25, "Porções", "cozinha"], ["p05", "Mandioca copo 350 ml", 5, "Porções", "cozinha"],
  ["b03", "Coca-Cola 600 ml", 7, "Bebidas", "", 1, 24], ["b06", "Brahma lata", 4, "Bebidas", "", 1, 24],
  ["b07", "Água s/ gás", 2, "Bebidas", "", 1, 24], ["b11", "Heineken 600 ml", 15, "Bebidas", "", 1, 12],
].map(([id, nome, preco, cat, setor, controla, minimo]) => ({ id, nome, preco, unidade: "un", cat, setor, controla: !!controla, minimo: minimo || 0 }));
CARDAPIO_INICIAL.find(p => p.id === "j01").sabores = "Carne (colchão mole); Frango com bacon; Linguiça; Kafta; Coração";

let banco = null;
const S = {
  usuario: null, loja: null, lojaPronta: false, abertas: {}, estoque: {}, logo: null, turno: null,
  fechadas: [], fechadasHoje: [], movs: [], caixamovHoje: [], info: null,
  papel: lerLocal("me_papel") || "", nome: lerLocal("me_nome") || "", caixaLiberado: false, online: navigator.onLine,
  view: "mesas", dia: hoje(), periodo: "todos", open: null, cat: "Todas", q: "", closing: null, confirmCancel: false, transf: null,
  draft: null, aj: null, peso: null, estForm: null, ultimo: null, err: "", pendente: false, conectado: true,
  ponto: "", obs: "", editObs: null, obsEditVal: undefined, sabor: null, cliForm: null,
  caixaForm: null, rel: { de: hoje(), ate: hoje(), dados: null, carregando: false },
  pin: { v: "", v2: "", etapa: 1, erro: "" }, garcons: null, avisos: [], consumosHoje: [], funcForm: "", rank: { de: "", ate: "", dados: null, carregando: false },
  login: { modo: "entrar", email: "", senha: "", senha2: "", erro: "", ok: "", ocupado: false },
};
const desligar = { garcons: null, loja: null, abertas: null, estoque: null, logo: null, turno: null, hoje: null, fechadas: null, cxmov: null, consumo: null };

const ehCaixa = () => S.papel === "caixa" && S.caixaLiberado;
const setorDoAparelho = () => SETORES[S.papel] ? S.papel : "";
const modo = () => ehCaixa() ? "" : setorDoAparelho() ? "setor" : "garcom";
const APARELHO = (() => { let d = lerLocal("me_aparelho"); if (!d) { d = Math.random().toString(36).slice(2, 10); guardar("me_aparelho", d) } return d })();
let prontosVistos = null;

function toast(msg, ms = 2800) { const t = document.getElementById("toast"); t.textContent = msg; t.hidden = false; clearTimeout(toast._t); toast._t = setTimeout(() => t.hidden = true, ms) }
const CFG_PADRAO = { nome: "", numMesas: 20, numFichas: 20, taxaServico: 0, couvert: 0, couvertAuto: false, produtos: [], happy: { ativo: false, ini: "17:00", fim: "20:00", dias: [1, 2, 3, 4, 5] }, pix: { chave: "", nome: "", cidade: "" } };
let cfgMemo = null, cfgDe = null;
function cfg() {
  const c = (S.loja && S.loja.config) || {};
  if (c === cfgDe && cfgMemo) return cfgMemo;
  // cardápio do sistema antigo: "Vai p/ brasa" e "Vai p/ cozinha" viram o Preparo
  const produtos = (c.produtos || []).map(p => p.setor != null ? p : { ...p, setor: p.churras ? "churrasqueira" : p.coz ? "cozinha" : "" });
  cfgDe = c; cfgMemo = { ...CFG_PADRAO, ...c, produtos, happy: { ...CFG_PADRAO.happy, ...(c.happy || {}) }, pix: { ...CFG_PADRAO.pix, ...(c.pix || {}) } };
  return cfgMemo;
}
const prod = pid => (cfg().produtos || []).find(p => p.id === pid);
/* ---------- recursos do Empório dos Assados (ligados em Ajustes; no Empório já vêm ligados) ---------- */
const ehEmporio = () => /emp[oó]rio/i.test(cfg().nome || "");
const usaEsgotado = () => { const v = cfg().mostrarEstoque; return v == null ? ehEmporio() : !!v };
const usaLiberacao = () => { const v = cfg().garcomLiberacao; return v == null ? ehEmporio() : !!v };
/* Mais Delivery: forma de pagamento que fica à parte do caixa (o app paga toda segunda-feira) */
const MD = "Mais Delivery";
const usaMaisDelivery = () => { const v = cfg().maisDelivery; return v == null ? ehEmporio() : !!v };
/* Cores das mesas: verde = livre, vermelha = ocupada */
const usaCoresMesa = () => { const v = cfg().coresMesa; return v == null ? ehEmporio() : !!v };
const formasPag = () => usaMaisDelivery() ? [...FORMAS, MD] : FORMAS;
const segundaDe = iso => { const [a, m, d] = iso.split("-").map(Number); const dt = new Date(a, m - 1, d); dt.setDate(dt.getDate() - (dt.getDay() + 6) % 7); return dataISO(dt) };
let mdCarregando = 0;
async function carregarMdSemanas() {
  if (!usaMaisDelivery() || mdCarregando > Date.now() - 60000) return;
  mdCarregando = Date.now();
  const seg = segundaDe(hoje()), segAnt = somaDias(seg, -7);
  try {
    const regs = await banco.lerColecao("fechadas", [["dia", ">=", segAnt]]);
    const soma = (de, ate) => { let v = 0, n = 0; for (const r of regs) if (r.dia >= de && r.dia <= ate) { const x = formasDe(r).filter(p => p.forma === MD).reduce((s, p) => s + p.valor, 0); if (x) { v += x; n++ } } return { v: cent(v), n } };
    S.mdSemanas = { seg, segAnt, atual: soma(seg, somaDias(seg, 6)), passada: soma(segAnt, somaDias(segAnt, 6)) };
  } catch (e) { S.mdSemanas = null }
  render();
}
function blocoMaisDelivery(res) {
  if (!usaMaisDelivery()) return "";
  if (!S.mdSemanas || S.mdSemanas.seg !== segundaDe(hoje())) setTimeout(carregarMdSemanas, 0);
  const W = S.mdSemanas;
  return `<section class="cartao md-bloco"><div class="md-cab"><h3>Mais Delivery</h3><small>Fica à parte: não entra no dinheiro da gaveta nem no total recebido. O Mais Delivery paga toda segunda-feira.</small></div>
    <div class="md-kpis"><div><small>${S.dia === hoje() ? "Hoje" : dataBR(S.dia)}</small><b class="num">${brl(res.md)}</b><span>${res.mdN} pedido(s)</span></div>
    ${W ? `<div class="dest"><small>Esta semana (desde segunda ${dataBR(W.seg).slice(0, 5)})</small><b class="num">${brl(W.atual.v)}</b><span>${W.atual.n} pedido(s) · recebe na segunda ${dataBR(somaDias(W.seg, 7)).slice(0, 5)}</span></div>
    <div><small>Semana passada (${dataBR(W.segAnt).slice(0, 5)} a ${dataBR(somaDias(W.segAnt, 6)).slice(0, 5)})</small><b class="num">${brl(W.passada.v)}</b><span>${W.passada.n} pedido(s) · a receber na segunda ${dataBR(W.seg).slice(0, 5)}</span></div>` : `<div><small>Semana</small><b class="num">…</b><span>carregando</span></div>`}</div></section>`;
}
const qtdEstoque = p => S.estoque[String(p.id).split("~")[0]] || 0;
/* devolve a mensagem se não der para lançar essa quantidade (null = pode) */
function faltaEstoque(p, qtd = 1) {
  if (!usaEsgotado() || !p) return null;
  const base = prod(String(p.id).split("~")[0]) || p;
  if (!base.controla) return null;
  const tem = qtdEstoque(base);
  if (tem <= 0) return base.nome + " está esgotado.";
  if (tem + 0.0001 < qtd) return "Só tem " + qtdTxt(tem, base.unidade) + " de " + base.nome + " no estoque.";
  return null;
}
const setoresEmUso = () => { const u = new Set((cfg().produtos || []).flatMap(setoresDoProd)); return Object.keys(SETORES).filter(k => u.has(k)) };
/* itens lançados no sistema antigo (ch/feitos e kz/kf) continuam funcionando */
function normItem(id, i) {
  if (i.s) return { id, ...i };
  if (i.ch) return { id, ...i, s: "churrasqueira", f: i.f ?? i.feitos ?? 0, pe: i.pe ?? i.prontoEm };
  if (i.kz) return { id, ...i, s: "cozinha", f: i.f ?? i.kf ?? 0, tf: i.tf ?? i.ktf, pe: i.pe ?? i.kpe };
  return { id, ...i };
}
function itensDe(c) { return Object.entries((c && c.itens) || {}).filter(([, i]) => i && i.qtd > 0).map(([id, i]) => normItem(id, i)).sort((a, b) => a.t - b.t) }
function totalDe(c) { return cent(itensDe(c).reduce((s, i) => s + totalItem(i), 0)) }
function situacao(p) {
  if (!p.controla) return { cls: "off", txt: "Sem controle" };
  const q = S.estoque[p.id] || 0;
  if (q <= 0) return { cls: "zero", txt: "Zerado" };
  if (q <= (p.minimo || 0)) return { cls: "baixo", txt: "Acabando" };
  return { cls: "ok", txt: "Em dia" };
}
function vendidoHoje() {
  const v = {};
  const soma = i => { const id = String(i.pid).split("~")[0]; v[id] = arred((v[id] || 0) + i.qtd) };
  for (const r of S.fechadasHoje) for (const i of r.itens || []) soma(i);
  // mesas e comandas ainda abertas também contam (o estoque já baixou quando o garçom lançou)
  for (const [k, c] of Object.entries(S.abertas)) if (!k.startsWith("func-")) for (const i of itensDe(c)) soma(i);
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
const travadoLicenca = () => { if (banco.demo || licenca().ativo) return false; toast("Licença vencida. Novos pedidos estão bloqueados."); return true };
function faixaLicenca() {
  const l = licenca(); if (!S.lojaPronta || banco.demo) return "";
  const contato = ehCaixa() ? `<button class="btn peq" data-act="view" data-v="config">Pagar com Pix</button>` : "";
  if (!l.ativo) return `<div class="aviso perigo"><span><b>Licença vencida.</b> Novos pedidos estão bloqueados. As vendas continuam salvas.</span>${contato}</div>`;
  if (!ehCaixa()) return "";
  if (l.modo === "teste" && l.dias <= 3) return `<div class="aviso amarelo"><span>Período de teste: faltam <b>${l.dias} dia(s)</b>.</span>${contato}</div>`;
  if (l.modo === "licenca" && l.dias <= 5) return `<div class="aviso amarelo"><span>A licença vence em <b>${dataBR(l.validade)}</b> (${l.dias} dia(s)).</span>${contato}</div>`;
  return "";
}
function msgErro(e) {
  const c = (e && e.code) || "";
  if (/permission-denied/.test(c)) return "A licença venceu ou esta conta não tem permissão. Fale com o suporte.";
  return "Não foi possível salvar: " + ((e && e.message) || e);
}

/* ---------- happy hour ---------- */
function happyAgora() {
  const h = cfg().happy || {}; if (!h.ativo) return false;
  const d = new Date(); const m = d.getHours() * 60 + d.getMinutes();
  const hm = s => { const [a, b] = String(s || "0:0").split(":").map(Number); return (a || 0) * 60 + (b || 0) };
  const ini = hm(h.ini), fim = hm(h.fim);
  const dias = h.dias || [];
  if (ini <= fim) return dias.includes(d.getDay()) && m >= ini && m < fim;
  // passa da meia-noite: depois da meia-noite vale o dia de antes
  if (m >= ini) return dias.includes(d.getDay());
  return m < fim && dias.includes((d.getDay() + 6) % 7);
}
const precoAgora = p => happyAgora() && +p.promo > 0 ? +p.promo : +p.preco || 0;

/* ---------- gravar ---------- */
function gravar(ops, okMsg) {
  if (!banco) return;
  // o aparelho mostra a mudança na hora; a nuvem recebe quando houver internet
  banco.aplicar(ops).then(() => { }, e => toast(msgErro(e)));
  if (okMsg) toast(okMsg);
}
const movEstoque = (pid, delta) => { const p = prod(String(pid).split("~")[0]); return p && p.controla && delta ? [{ op: "set", p: "dados/estoque", d: { [p.id]: INC(arred(delta)) } }] : [] };
const baseComanda = key => { const [tipo, n] = key.split("-"); return { tipo, n: +n } };

function addItem(key, p, extra = {}) {
  if (travadoLicenca()) return;
  { const falta = faltaEstoque(p, p.unidade === "kg" ? (+extra.gramas || 0) / 1000 : 1); if (falta) { toast(falta); return } }
  const c = S.abertas[key]; const agora = Date.now();
  const [setor = "", setor2 = ""] = setoresDoProd(p);
  const obs = String(extra.obs || "").slice(0, 60);
  const ops = [];
  const novaComanda = !c || !itensDe(c).length;
  const cab = { ...baseComanda(key), ...(novaComanda ? { abertaEm: agora, status: "aberta", abriu: S.nome || "" } : {}) };
  const ehPromo = extra.preco == null && happyAgora() && +p.promo > 0;
  const ehFunc = key.startsWith("func-");
  const marca = it => { if (setor) Object.assign(it, { s: setor, f: 0, tf: agora, dev: APARELHO }); if (setor2) Object.assign(it, { s2: setor2, f2: 0, tf2: agora }); if (ehPromo && !ehFunc) it.hh = true; if (ehFunc) it.ref = precoVenda; return it };
  const precoVenda = extra.preco != null ? extra.preco : precoAgora(p);
  const preco = ehFunc ? 0 : precoVenda;
  if (p.unidade === "kg") {
    const kg = arred((+extra.gramas || 0) / 1000);
    if (!(kg > 0 && kg <= 50)) { toast("Peso inválido"); return }
    const it = marca({ pid: p.id, nome: p.nome, preco, un: "kg", qtd: kg, t: agora, obs, por: S.nome || "" });
    ops.push({ op: "set", p: "abertas/" + key, d: { ...cab, itens: { [uid()]: it } } }, ...movEstoque(p.id, -kg));
  } else {
    const ex = itensDe(c).find(i => i.pid === p.id && i.un !== "kg" && (i.obs || "") === obs && i.preco === preco && (i.por || "") === (S.nome || ""));
    if (ex) {
      const d = { qtd: INC(1) };
      if (ex.s) { d.dev = APARELHO; if ((ex.f || 0) >= ex.qtd) d.tf = agora; if (ex.s2 && (ex.f2 || 0) >= ex.qtd) d.tf2 = agora }
      ops.push({ op: "set", p: "abertas/" + key, d: { ...cab, itens: { [ex.id]: d } } });
    } else {
      const it = marca({ pid: p.id, nome: p.nome, preco, un: "un", qtd: 1, t: agora, obs, por: S.nome || "" });
      ops.push({ op: "set", p: "abertas/" + key, d: { ...cab, itens: { [uid()]: it } } });
    }
    ops.push(...movEstoque(p.id, -1));
  }
  gravar(ops);
}
function mudarQtd(key, id, delta) {
  const c = S.abertas[key]; const it = c && c.itens && c.itens[id]; if (!it || it.un === "kg") return;
  if (delta > 0 && travadoLicenca()) return;
  if (delta > 0) { const falta = faltaEstoque(prod(String(it.pid).split("~")[0]), delta); if (falta) { toast(falta); return } }
  const nova = it.qtd + delta;
  if (nova <= 0) return removerItem(key, id);
  const d = { qtd: INC(delta) };
  if (it.s) { if (delta > 0) { d.dev = APARELHO; if ((it.f || 0) >= it.qtd) d.tf = Date.now(); if (it.s2 && (it.f2 || 0) >= it.qtd) d.tf2 = Date.now() } if ((it.f || 0) > nova) d.f = nova; if ((it.f2 || 0) > nova) d.f2 = nova }
  gravar([{ op: "set", p: "abertas/" + key, d: { ...baseComanda(key), itens: { [id]: d } } }, ...movEstoque(it.pid, -delta)]);
}
function removerItem(key, id) {
  const c = S.abertas[key]; const it = c && c.itens && c.itens[id]; if (!it) return;
  const resta = itensDe(c).filter(i => i.id !== id).length;
  gravar([resta ? { op: "set", p: "abertas/" + key, d: { itens: { [id]: DEL } } } : { op: "delete", p: "abertas/" + key }, ...movEstoque(it.pid, it.qtd)]);
}
function marcarPronto(key, id, setor) {
  const c = S.abertas[key]; if (!c) return;
  const lista = id ? [normItem(id, (c.itens || {})[id] || {})] : itensDe(c).filter(i => i.s === setor || i.s2 === setor);
  const itens = {};
  for (const it of lista) {
    if (!it.s) continue;
    const s = setor || it.s;
    if (pendNo(it, s) <= 0) continue;
    const d = s === it.s2 ? { f2: it.qtd } : { f: it.qtd };
    // o garçom só é avisado quando o item fica pronto em todos os setores
    const outro = s === it.s2 ? it.s : it.s2;
    if (!outro || pendNo(it, outro) <= 0) d.pe = Date.now();
    itens[it.id] = d;
  }
  if (Object.keys(itens).length) gravar([{ op: "set", p: "abertas/" + key, d: { itens } }]);
}

/* aviso no celular do garçom quando a cozinha ou o bar marca pronto */
function verificarProntos() {
  const atual = new Set(), novos = [];
  for (const c of Object.values(S.abertas)) for (const i of itensDe(c)) {
    if (!i.s || !i.pe || pendente(i) > 0) continue;
    const k = c.id + ":" + i.id + ":" + i.pe; atual.add(k);
    if (prontosVistos && !prontosVistos.has(k) && (!i.dev || i.dev === APARELHO)) novos.push({ k, onde: nomeCom(c.tipo, c.n) + (c.cliente ? " · " + c.cliente : ""), txt: i.qtd + "× " + i.nome, setor: (SETORES[i.s] || {}).pronto || "Pronto" });
  }
  prontosVistos = atual;
  if (!novos.length || setorDoAparelho()) return;
  S.avisos.push(...novos);
  try { if (navigator.vibrate) navigator.vibrate([400, 150, 400, 150, 600]) } catch (e) { }
  if (S.somLigado) bip();
}
function faixaAvisos() {
  if (!S.avisos.length) return "";
  return S.avisos.map((a, n) => `<div class="aviso pronto-coz"><span><b>${esc(a.setor)} · ${esc(a.onde)}</b> ${esc(a.txt)}</span><button class="btn peq ouro" data-act="okAviso" data-n="${n}">Peguei</button></div>`).join("");
}

/* ---------- fechar conta ---------- */
function contaDe(c, cl) {
  const C = cfg();
  const subtotal = totalDe(c);
  const dv = Math.max(0, num(cl.desc) || 0);
  const desconto = cent(Math.min(subtotal, cl.descPct ? subtotal * Math.min(dv, 100) / 100 : dv));
  const base = cent(subtotal - desconto);
  const pct = +C.taxaServico || 0;
  const taxa = cl.taxa && pct > 0 ? cent(base * pct / 100) : 0;
  const pessoas = Math.max(1, parseInt(cl.pessoas) || 1);
  const couvert = cl.couvert && +C.couvert > 0 ? cent(+C.couvert * pessoas) : 0;
  const total = cent(base + taxa + couvert);
  const antes = pagoAntes(c);
  const pago = cent(antes + (cl.pags || []).reduce((s, p) => s + p.valor, 0));
  return { subtotal, desconto, base, pct, taxa, pessoas, couvert, total, pago, antes, restante: cent(Math.max(0, total - pago)), troco: cent(Math.max(0, pago - total)) };
}
/* ---------- haver na comanda: alguém paga uma parte e a mesa continua aberta ---------- */
const parciaisDe = c => Object.entries((c && c.parciais) || {}).filter(([, p]) => p && +p.valor > 0).map(([id, p]) => ({ id, ...p })).sort((a, b) => (a.t || 0) - (b.t || 0));
const pagoAntes = c => cent(parciaisDe(c).reduce((s, p) => s + (+p.valor || 0), 0));
const dinParciaisAbertos = desde => cent(Object.values(S.abertas).reduce((s, c) => s + parciaisDe(c).filter(p => p.forma === "Dinheiro" && (p.t || 0) >= desde).reduce((a, p) => a + p.valor, 0), 0));
function salvarParcial() {
  const f = S.parcialForm, key = S.open, c = S.abertas[key]; if (!f || !c) return;
  const v = cent(num(f.valor));
  if (!(v > 0)) { toast("Digite quanto a pessoa pagou."); return }
  const falta = cent(totalDe(c) - pagoAntes(c));
  if (v > falta + 0.004 && !confirm(`O valor (${brl(v)}) é maior que o que falta na comanda sem os 10% (${brl(falta)}). Lançar mesmo assim?`)) return;
  const forma = FORMAS.includes(f.forma) ? f.forma : "Dinheiro";
  const nome = String(f.nome || "").replace(/\s+/g, " ").trim().slice(0, 40);
  gravar([{ op: "set", p: "abertas/" + key, d: { parciais: { [uid()]: { valor: v, forma, nome, t: Date.now(), por: S.nome || "" } } } }], `Haver de ${brl(v)} lançado${nome ? " (" + nome + ")" : ""}`);
  S.parcialForm = null; render();
}
function tirarParcial(id) {
  const key = S.open, c = S.abertas[key]; const p = parciaisDe(c).find(x => x.id === id); if (!p) return;
  if (!confirm(`Tirar o haver de ${brl(p.valor)}${p.nome ? " (" + p.nome + ")" : ""}? Use só se foi lançado errado ou se o dinheiro foi devolvido.`)) return;
  gravar([{ op: "set", p: "abertas/" + key, d: { parciais: { [id]: DEL } } }], "Haver tirado da comanda");
}
function blocoParciais(c, tot) {
  const L = parciaisDe(c); if (!L.length) return "";
  const pago = pagoAntes(c);
  return `<div class="parciais">${L.map(p => `<div><span>Haver${p.nome ? " · <b>" + esc(p.nome) + "</b>" : ""} <small>${esc(p.forma)} · ${new Date(p.t).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}</small></span><b class="num">− ${brl(p.valor)}</b>${ehCaixa() ? `<button class="x" data-act="parcialTirar" data-id="${p.id}" aria-label="Tirar">×</button>` : ""}</div>`).join("")}
    <div class="falta-p"><span>Falta pagar (sem os 10%)</span><b class="num">${brl(Math.max(0, tot - pago))}</b></div></div>`;
}
function formParcial() {
  const f = S.parcialForm;
  return `<div class="cartao parcial-form"><b>Receber uma parte (haver)</b><p style="margin:4px 0 8px;color:var(--muted);font-size:13px">Quem vai embora paga a parte dela. O valor fica na comanda e é descontado quando a mesa fechar.</p>
    <label class="campo">Valor pago (R$)<input id="parcialValor" inputmode="decimal" value="${esc(f.valor || "")}" placeholder="0,00" autocomplete="off"></label>
    <div class="pag">${FORMAS.map(x => `<button data-act="parcialForma" data-p="${x}" aria-pressed="${f.forma === x}">${x}</button>`).join("")}</div>
    <label class="campo">Quem pagou (opcional)<input id="parcialNome" value="${esc(f.nome || "")}" maxlength="40" placeholder="Ex.: João"></label>
    <div class="linha"><button class="btn" data-act="parcialCancelar">Voltar</button><button class="btn ouro" data-act="parcialSalvar">Lançar haver</button></div></div>`;
}

function addPagamento() {
  const cl = S.closing; const c = S.abertas[S.open]; if (!cl || !c || !cl.forma) return false;
  const k = contaDe(c, cl);
  if (k.restante <= 0) return false;
  let v = num(cl.valor); if (!(v > 0)) v = k.restante;
  if (cl.forma !== "Dinheiro") v = Math.min(v, k.restante);
  cl.pags.push({ forma: cl.forma, valor: cent(v) }); cl.valor = ""; cl.forma = "";
  return true;
}
function fecharConta() {
  const key = S.open, c = S.abertas[key]; if (!c || !ehCaixa()) return;
  const cl = S.closing;
  let k = contaDe(c, cl);
  if (k.restante > 0 && cl.forma) { addPagamento(); k = contaDe(c, cl) }
  if (k.restante > 0) { toast("Falta receber " + brl(k.restante)); render(); return }
  const nomeTrocoHaver = cl.trocoHaver && k.troco > 0 ? String(c.cliente || cl.hvNome || "").trim() : "";
  if (cl.trocoHaver && k.troco > 0 && !nomeTrocoHaver) { toast("Digite o nome do cliente para guardar o haver."); return }
  for (const p of cl.pags) if (p.haver && saldoHaver(p.haver) + 0.004 < p.valor) { toast("O haver desse cliente não tem esse saldo. Confira."); return }
  // quanto ficou em cada forma (o troco sai do dinheiro)
  let falta = k.total; const pagamentos = [];
  for (const p of [...parciaisDe(c).map(x => ({ forma: x.forma, valor: x.valor, parcial: true, nome: x.nome || "" })), ...cl.pags]) { const v = cent(Math.min(p.valor, falta)); falta = cent(falta - v); if (v > 0 || !pagamentos.length) pagamentos.push({ forma: p.forma, valor: v, ...(p.parcial ? { parcial: true, nome: p.nome } : {}), ...(p.haver ? { haver: p.haver } : {}) }) }
  const { tipo, n } = baseComanda(key);
  const reg = {
    tipo, n, cliente: c.cliente || "", itens: itensDe(c).map(i => ({ pid: i.pid, nome: i.nome, preco: i.preco, un: i.un || "un", qtd: i.qtd, t: i.t, ...(i.obs ? { obs: i.obs } : {}), ...(i.por ? { por: i.por } : {}), ...(i.s ? { s: i.s } : {}) })),
    subtotal: k.subtotal, desconto: k.desconto, taxa: k.taxa, taxaPct: k.taxa ? k.pct : 0, couvert: k.couvert, pessoas: k.pessoas, total: k.total,
    pagamentos, pagamento: [...new Set(pagamentos.map(p => p.forma))].join(" + "), recebido: k.pago, troco: nomeTrocoHaver ? 0 : k.troco, ...(nomeTrocoHaver ? { trocoHaver: k.troco, haverDe: nomeTrocoHaver } : {}),
    abertaEm: c.abertaEm || Date.now(), fechadaEm: Date.now(), dia: hoje(), caixa: S.nome || "", abriu: c.abriu || "",
  };
  const id = uid();
  const onde = nomeTipo(tipo) + " " + n;
  const opsHv = [...cl.pags.filter(p => p.haver).flatMap(p => { const h = listaHaver().find(x => x.k === p.haver); return opsHaver(h ? h.nome : p.haver, -p.valor, "usou", { onde, conta: id }) }),
    ...(nomeTrocoHaver ? [...opsHaver(nomeTrocoHaver, k.troco, "deixou", { forma: "Dinheiro", onde, conta: id }), caixaMovHaver("reforco", k.troco, "Troco deixado como haver por " + nomeTrocoHaver)] : [])];
  gravar([{ op: "set", p: "fechadas/" + id, d: reg }, { op: "delete", p: "abertas/" + key }, ...opsHv]);
  fecharPainel();
  S.ultimo = { id, ...reg };
  toast(nomeTipo(tipo) + " " + n + " fechada · " + brl(k.total)); render();
}

/* ---------- haver (crédito que o cliente deixa para a próxima vez) ---------- */
const chaveHaver = nome => String(nome || "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-zA-Z0-9 ]/g, "").replace(/\s+/g, " ").trim().toLowerCase().replace(/ /g, "_").slice(0, 40);
const listaHaver = () => Object.entries(S.haver || {}).map(([k, h]) => ({ k, nome: h && h.nome || k, saldo: cent(+(h && h.saldo) || 0), t: h && h.t || 0 })).filter(h => h.saldo > 0.004).sort((a, b) => a.nome.localeCompare(b.nome));
const saldoHaver = k => cent(+((S.haver || {})[k] && S.haver[k].saldo) || 0);
function opsHaver(nome, valor, tipo, extra = {}) {
  const k = chaveHaver(nome); if (!k || !valor) return [];
  return [{ op: "set", p: "dados/haver", d: { [k]: { nome: String(nome).trim().slice(0, 40), saldo: INC(cent(valor)), t: Date.now() } } },
    { op: "set", p: "havermov/" + uid(), d: { t: Date.now(), dia: hoje(), cliente: String(nome).trim().slice(0, 40), chave: k, valor: cent(valor), tipo, por: S.nome || "", ...extra } }];
}
const caixaMovHaver = (tipo, valor, motivo) => ({ op: "set", p: "caixamov/" + uid(), d: { t: Date.now(), dia: hoje(), tipo, valor: cent(valor), motivo: motivo.slice(0, 80), por: S.nome || "", turno: S.turno && S.turno.abertoEm || 0 } });
function salvarHaverNovo() {
  const f = S.haverForm; if (!f) return;
  const nome = String(f.nome || "").replace(/\s+/g, " ").trim(); const v = num(f.valor);
  if (!nome) { toast("Digite o nome do cliente."); return }
  if (!(v > 0)) { toast("Digite o valor do haver."); return }
  const forma = FORMAS.includes(f.forma) ? f.forma : "Dinheiro";
  gravar([...opsHaver(nome, v, "deixou", { forma }), ...(forma === "Dinheiro" ? [caixaMovHaver("reforco", v, "Haver deixado por " + nome)] : [])], `Haver de ${brl(v)} para ${nome}`);
  S.haverForm = null; render();
}
function devolverHaver(k) {
  const h = listaHaver().find(x => x.k === k); if (!h) return;
  if (!confirm(`Devolver ${brl(h.saldo)} em dinheiro para ${h.nome}? O valor sai da gaveta e o haver zera.`)) return;
  gravar([...opsHaver(h.nome, -h.saldo, "devolveu", { forma: "Dinheiro" }), caixaMovHaver("sangria", h.saldo, "Devolução do haver de " + h.nome)], `Haver de ${h.nome} devolvido`);
}
function blocoHaver() {
  const L = listaHaver(); const tot = cent(L.reduce((s, h) => s + h.saldo, 0)); const f = S.haverForm;
  const nomesConhecidos = [...new Set([...L.map(h => h.nome), ...Object.values(S.abertas).map(c => c.cliente).filter(Boolean)])];
  return `<div class="secao"><h2>Haver dos clientes</h2><span>${L.length ? `${L.length} cliente(s) · ${brl(tot)} guardado` : "crédito que o cliente deixa para usar depois"}</span></div>
  ${f ? `<div class="cartao perda-form"><h3>Novo haver</h3><div class="perda-campos">
      <label class="campo">Cliente<input id="hvNome" list="listaHvNomes" value="${esc(f.nome || "")}" maxlength="40" placeholder="Nome do cliente" autocomplete="off"></label>
      <datalist id="listaHvNomes">${nomesConhecidos.map(n => `<option value="${esc(n)}">`).join("")}</datalist>
      <label class="campo">Valor (R$)<input id="hvValor" inputmode="decimal" value="${esc(f.valor || "")}" placeholder="0,00"></label>
      <label class="campo">Pagou com<select id="hvForma">${FORMAS.map(x => `<option ${f.forma === x ? "selected" : ""}>${x}</option>`).join("")}</select></label></div>
      <p class="mini">Em dinheiro, o valor entra na gaveta (conta como reforço). O haver fica guardado no nome do cliente e aparece no fechamento da conta dele.</p>
      <div class="linha"><button class="btn limpo" data-act="hvCancelar">Cancelar</button><button class="btn ouro" data-act="hvSalvar">Guardar haver</button></div></div>`
    : `<div class="linha" style="margin-bottom:12px"><button class="btn ouro" data-act="hvNovo">+ Novo haver</button></div>`}
  ${L.length ? `<div class="cartao tabela"><table><thead><tr><th>Cliente</th><th class="r">Saldo</th><th>Desde</th><th></th></tr></thead><tbody>
    ${L.map(h => `<tr><td><b>${esc(h.nome)}</b></td><td class="r num"><b>${brl(h.saldo)}</b></td><td class="num">${h.t ? new Date(h.t).toLocaleDateString("pt-BR") : ""}</td>
      <td class="r"><button class="btn limpo peq" data-act="hvDevolver" data-k="${esc(h.k)}">Devolver em dinheiro</button></td></tr>`).join("")}</tbody></table></div>`
    : `<div class="vazio">Nenhum cliente com haver.</div>`}`;
}
/* no fechamento: usar o haver do cliente e deixar o troco como haver */
function blocoHaverConta(c, cl, k) {
  const L = listaHaver(); let h = "";
  if (k.restante > 0 && L.length) {
    const kc = chaveHaver(c.cliente); const usados = Object.fromEntries((cl.pags || []).filter(p => p.haver).map(p => [p.haver, p.valor]));
    const disp = L.map(x => ({ ...x, livre: cent(x.saldo - (usados[x.k] || 0)) })).filter(x => x.livre > 0);
    if (disp.length) {
      const sel = cl.hvCli && disp.some(x => x.k === cl.hvCli) ? cl.hvCli : disp.some(x => x.k === kc) ? kc : "";
      const x = disp.find(y => y.k === sel);
      h += `<div class="haver-conta"><span>Haver</span><select id="hvCliConta"><option value="">Usar haver de…</option>${disp.map(y => `<option value="${esc(y.k)}" ${y.k === sel ? "selected" : ""}>${esc(y.nome)} · ${brl(y.livre)}</option>`).join("")}</select>
        ${x ? `<button class="btn peq ouro" data-act="hvUsar" data-k="${esc(x.k)}">Usar ${brl(Math.min(x.livre, k.restante))}</button>` : ""}</div>`;
    }
  }
  const trocoAgora = k.restante > 0 && cl.forma === "Dinheiro" && num(cl.valor) > k.restante ? cent(num(cl.valor) - k.restante) : k.troco;
  if (trocoAgora > 0) {
    h += `<label class="ck haver-troco"><input type="checkbox" id="hvTroco" ${cl.trocoHaver ? "checked" : ""}> Deixar o troco (${brl(trocoAgora)}) como haver</label>
      ${cl.trocoHaver && !c.cliente ? `<input id="hvTrocoNome" class="inp" value="${esc(cl.hvNome || "")}" maxlength="40" placeholder="Nome do cliente para o haver" list="listaHvConta"><datalist id="listaHvConta">${L.map(y => `<option value="${esc(y.nome)}">`).join("")}</datalist>` : cl.trocoHaver ? `<p class="mini">Fica no nome de <b>${esc(c.cliente)}</b>.</p>` : ""}`;
  }
  return h;
}

/* consumo dos funcionários: baixa o estoque, mas não entra no caixa */
function registrarConsumo(key) {
  const c = S.abertas[key]; if (!c || !itensDe(c).length) return;
  const n = baseComanda(key).n;
  const itens = itensDe(c).map(i => ({ pid: i.pid, nome: i.nome, un: i.un || "un", qtd: i.qtd, ref: i.ref || 0, t: i.t, ...(i.obs ? { obs: i.obs } : {}), ...(i.por ? { por: i.por } : {}) }));
  const ref = cent(itens.reduce((s, i) => s + i.ref * i.qtd, 0));
  gravar([{ op: "set", p: "consumos/" + uid(), d: { n, func: nomeFunc(n) || ("Funcionário " + n), itens, ref, dia: hoje(), t: Date.now(), abertaEm: c.abertaEm || Date.now(), por: S.nome || "" } }, { op: "delete", p: "abertas/" + key }],
    "Consumo de " + (nomeFunc(n) || "funcionário") + " registrado");
  fecharPainel();
}
function addFuncionario() {
  const nome = (document.getElementById("funcNome")?.value || "").replace(/\s+/g, " ").trim().slice(0, 30);
  if (!nome) { toast("Digite o nome do funcionário."); return }
  const lista = (cfg().funcionarios || []).slice();
  if (lista.some(f => f.nome.toLowerCase() === nome.toLowerCase())) { toast("Esse funcionário já está na lista."); return }
  lista.push({ n: Math.max(0, ...lista.map(f => f.n)) + 1, nome });
  gravar([{ op: "set", p: "", d: { config: { funcionarios: lista } } }], nome + " adicionado");
  S.funcForm = ""; render();
}
function rmFuncionario(n) {
  const c = S.abertas["func-" + n];
  if (c && itensDe(c).length) { toast("Registre ou cancele o consumo aberto antes de tirar da lista."); return }
  if (!confirm("Tirar " + nomeFunc(n) + " da lista? O consumo já registrado continua nos relatórios.")) return;
  gravar([{ op: "set", p: "", d: { config: { funcionarios: (cfg().funcionarios || []).filter(f => f.n !== n) } } }]);
}
/* ranking de vendas por funcionário (para bonificação) */
async function carregarRanking() {
  const K = S.rank;
  if (!K.de) { K.de = hoje().slice(0, 8) + "01"; K.ate = hoje() }
  K.carregando = true; render();
  try {
    const regs = await banco.lerColecao("fechadas", [["dia", ">=", K.de], ["dia", "<=", K.ate]]);
    const pessoas = {};
    const simples = t => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
    const chave = nome => { const n = String(nome || "").trim(); const f = (cfg().funcionarios || []).find(x => simples(x.nome) === simples(n)); return f ? f.nome : (n || "Sem nome") };
    for (const r of regs) {
      const sub = (r.itens || []).reduce((s, i) => s + totalItem(i), 0) || 1;
      for (const i of r.itens || []) {
        const nome = chave(i.por || r.abriu);
        const pe = pessoas[nome] || (pessoas[nome] = { nome, valor: 0, itens: 0, contas: new Set(), servico: 0 });
        pe.valor = cent(pe.valor + totalItem(i)); pe.itens += i.un === "kg" ? 1 : i.qtd; pe.contas.add(r.id || r.fechadaEm);
        if (r.taxa > 0) pe.servico = cent(pe.servico + r.taxa * totalItem(i) / sub);
      }
    }
    const lista = Object.values(pessoas).map(x => ({ ...x, contas: x.contas.size })).sort((a, b) => b.valor - a.valor);
    K.dados = { lista, total: cent(lista.reduce((s, x) => s + x.valor, 0)) };
  } catch (e) { K.dados = null; toast("Precisa de internet para juntar as vendas.") }
  K.carregando = false; render();
}
const bonusPct = () => Math.max(0, +(cfg().bonusPct || 0));
function blocoRanking() {
  const K = S.rank, D = K.dados, h = hoje(), mes = h.slice(0, 8) + "01";
  const [a, m] = h.split("-").map(Number); const mesAnt = dataISO(new Date(a, m - 2, 1)), fimMesAnt = dataISO(new Date(a, m - 1, 0));
  const at = (t, de, ate) => `<button class="btn peq${K.de === de && K.ate === ate ? " ouro" : ""}" data-act="rkPeriodo" data-de="${de}" data-ate="${ate}">${t}</button>`;
  const pct = bonusPct();
  let corpo;
  if (K.carregando) corpo = `<div class="vazio">Juntando as vendas…</div>`;
  else if (!D) corpo = `<div class="vazio">Escolha o período.</div>`;
  else if (!D.lista.length) corpo = `<div class="vazio">Nenhuma venda neste período.</div>`;
  else {
    const max = D.lista[0].valor || 1;
    corpo = `<div class="cartao tabela"><table><thead><tr><th>#</th><th>Funcionário</th><th class="r">Vendeu</th><th>Participação</th><th class="r">Itens</th><th class="r">Atendimentos</th><th class="r">Serviço</th>${pct ? `<th class="r">Bônus (${String(pct).replace(".", ",")}%)</th>` : ""}</tr></thead><tbody>
      ${D.lista.map((x, i) => `<tr${i === 0 ? ' class="rk-1"' : ""}><td class="num"><b>${i + 1}º</b></td><td><b>${esc(x.nome)}</b></td><td class="r num"><b>${brl(x.valor)}</b></td>
        <td class="rk-barra"><i style="width:${Math.round(x.valor / max * 100)}%"></i><small class="num">${D.total ? Math.round(x.valor / D.total * 100) : 0}%</small></td>
        <td class="r num">${Math.round(x.itens)}</td><td class="r num">${x.contas}</td><td class="r num">${brl(x.servico)}</td>${pct ? `<td class="r num"><b>${brl(cent(x.valor * pct / 100))}</b></td>` : ""}</tr>`).join("")}
      </tbody></table></div>
      <p class="mini">Cada item conta para quem lançou (o nome digitado no celular). "Atendimentos" é em quantas contas a pessoa lançou algum item. O consumo dos funcionários não entra aqui.</p>`;
  }
  return `<div class="secao"><h2>Ranking de vendas</h2><span>para bonificação · ${dataBR(K.de)} a ${dataBR(K.ate)}</span></div>
  <div class="barra-ferr rel-filtro">${at("Hoje", h, h)}${at("7 dias", somaDias(h, -6), h)}${at("Este mês", mes, h)}${at("Mês passado", mesAnt, fimMesAnt)}
    <label class="campo">De <input type="date" id="rkDe" class="inp" value="${K.de}"></label><label class="campo">Até <input type="date" id="rkAte" class="inp" value="${K.ate}"></label>
    <label class="campo">Bônus (% sobre o que vendeu)<input id="rkBonus" class="inp" inputmode="decimal" value="${pct ? String(pct).replace(".", ",") : ""}" placeholder="Ex.: 2" style="width:110px"></label>
    ${D && D.lista.length ? `<button class="btn" data-act="rkImprimir">Imprimir</button><button class="btn" data-act="rkPlanilha">Baixar planilha</button>` : ""}</div>${corpo}`;
}
function imprimirRanking() {
  const K = S.rank, D = K.dados; if (!D) return; const pct = bonusPct();
  document.getElementById("cupom").innerHTML = `${S.logo ? `<img class="clogo" src="${S.logo}" alt="">` : ""}<h3>${esc(cfg().nome || NOME_APP)}</h3>
  <p><b>Ranking de vendas</b><br>${dataBR(K.de)} a ${dataBR(K.ate)}</p><hr>
  <table>${D.lista.map((x, i) => `<tr><td>${i + 1}º ${esc(x.nome)}<br><small>${Math.round(x.itens)} itens · ${x.contas} atend.${pct ? " · bônus " + brl(cent(x.valor * pct / 100)) : ""}</small></td><td class="r">${brl(x.valor)}</td></tr>`).join("")}</table><hr>
  <table><tr><td><b>TOTAL</b></td><td class="r"><b>${brl(D.total)}</b></td></tr></table>`;
  window.print();
}
function planilhaRanking() {
  const K = S.rank, D = K.dados; if (!D) return; const pct = bonusPct();
  const L = [csvCampo(`${cfg().nome || "Espetinho"} - Ranking de vendas de ${dataBR(K.de)} a ${dataBR(K.ate)}`), "", ["Posição", "Funcionário", "Vendeu (R$)", "Itens", "Atendimentos", "Serviço (R$)", ...(pct ? [`Bônus ${pct}% (R$)`] : [])].map(csvCampo).join(";")];
  D.lista.forEach((x, i) => L.push([i + 1 + "º", x.nome, brlCsv(x.valor), String(Math.round(x.itens)), String(x.contas), brlCsv(x.servico), ...(pct ? [brlCsv(x.valor * pct / 100)] : [])].map(csvCampo).join(";")));
  baixar(`ranking-vendas-${K.de}-a-${K.ate}.csv`, "\ufeff" + L.join("\r\n"), "text/csv;charset=utf-8");
}
function viewFunc() {
  const lista = cfg().funcionarios || [];
  const cards = lista.map(f => {
    const c = S.abertas["func-" + f.n]; const its = itensDe(c);
    const preparo = its.reduce((s, i) => s + pendente(i), 0);
    return `<div class="func-card"><button class="mesa ${its.length ? "occ" : ""}" data-act="abrir" data-k="func-${f.n}" aria-label="Funcionário ${esc(f.nome)}">
      <span class="rot">${its.length ? "Consumindo" : "Funcionário"}</span><span class="n func-nome">${esc(f.nome)}</span>
      ${its.length ? `<span class="info num">${its.length} ${its.length === 1 ? "item" : "itens"} · ${minutos(c.abertaEm)}</span>` : ""}
      ${preparo ? `<span class="brasa-tag" title="Itens em preparo"><svg><use href="#i-panela"/></svg>${preparo}</span>` : ""}</button>
      ${ehCaixa() ? `<button class="x func-x" data-act="rmFunc" data-n="${f.n}" aria-label="Tirar ${esc(f.nome)} da lista">×</button>` : ""}</div>`;
  }).join("");
  const hojeL = S.consumosHoje.slice().sort((a, b) => b.t - a.t);
  const totRef = cent(hojeL.reduce((s, x) => s + (x.ref || 0), 0));
  return `<p style="color:var(--muted);margin:0 0 14px;max-width:75ch">Consumo dos funcionários: vai para a churrasqueira e a cozinha e <b>baixa o estoque</b>, mas <b>não tem valor e não entra no caixa</b>. Toque no funcionário, lance o que ele vai consumir e, no fim, toque em <b>Registrar consumo</b>.</p>
  ${lista.length ? `<div class="grade">${cards}</div>` : `<div class="vazio">Nenhum funcionário cadastrado${ehCaixa() ? ". Adicione abaixo." : ". Peça para o caixa cadastrar."}</div>`}
  ${ehCaixa() ? `<div class="linha" style="max-width:520px;margin-top:14px"><input id="funcNome" class="inp" value="${esc(S.funcForm || "")}" maxlength="30" placeholder="Nome do funcionário" autocomplete="off"><button class="btn ouro" data-act="addFunc">+ Adicionar</button></div>` : ""}
  <div class="secao"><h2>Consumo registrado hoje</h2><span>${hojeL.length ? "valor de referência " + brl(totRef) + " · não entra no caixa" : ""}</span></div>
  ${hojeL.length ? `<div class="cartao tabela"><table><thead><tr><th>Hora</th><th>Funcionário</th><th>Itens</th><th class="r">Valor de referência</th></tr></thead><tbody>
    ${hojeL.map(x => `<tr><td class="num">${hora(x.t)}</td><td><b>${esc(x.func)}</b></td><td class="it">${esc(x.itens.map(descreverItem).join(", "))}</td><td class="r num">${brl(x.ref || 0)}</td></tr>`).join("")}</tbody></table></div>`
    : `<div class="vazio">Nenhum consumo registrado hoje.</div>`}
  ${ehCaixa() ? blocoRanking() : ""}`;
}

function cancelarComanda(key) {
  const c = S.abertas[key]; if (!c) return;
  gravar([{ op: "delete", p: "abertas/" + key }, ...itensDe(c).flatMap(i => movEstoque(i.pid, i.qtd))], "Comanda cancelada");
}
/* transferir uma comanda inteira para outra mesa (se a outra estiver aberta, junta as duas) */
function transferir(de, para) {
  if (de === para) { toast("Escolha outra mesa ou comanda."); return }
  const a = S.abertas[de]; if (!a) return;
  const b = S.abertas[para]; const bTem = b && itensDe(b).length;
  const cab = { ...baseComanda(para), status: bTem ? b.status : a.status || "aberta", abertaEm: bTem ? Math.min(b.abertaEm || Date.now(), a.abertaEm || Date.now()) : a.abertaEm || Date.now() };
  const cli = [bTem && b.cliente, a.cliente].filter(Boolean).join(" + ");
  if (cli) cab.cliente = cli.slice(0, 60);
  if (a.abriu && !bTem) cab.abriu = a.abriu;
  const parciais = { ...(bTem && b.parciais || {}), ...(a.parciais || {}) };
  if (Object.keys(parciais).length) cab.parciais = JSON.parse(JSON.stringify(parciais));
  const itens = JSON.parse(JSON.stringify(Object.fromEntries(itensDe(a).map(({ id, ...i }) => [id, i]))));
  gravar([{ op: "set", p: "abertas/" + para, d: { ...cab, itens } }, { op: "delete", p: "abertas/" + de }],
    (bTem ? "Juntou com " : "Transferida para ") + nomeTipo(cab.tipo) + " " + cab.n);
  S.transf = null; S.open = para; render();
}

/* ---------- caixa: abertura, sangria, fechamento ---------- */
const formasDe = r => r.pagamentos && r.pagamentos.length ? r.pagamentos : [{ forma: r.pagamento || "Outros", valor: r.total }];
function resumoVendas(regs) {
  const por = Object.fromEntries(FORMAS.map(f => [f, 0]));
  let total = 0, taxa = 0, couvert = 0, desconto = 0;
  for (const r of regs) {
    total += r.total; taxa += r.taxa || 0; couvert += r.couvert || 0; desconto += r.desconto || 0;
    for (const p of formasDe(r)) por[p.forma] = cent((por[p.forma] || 0) + p.valor);
  }
  const md = cent(por[MD] || 0), mdN = regs.filter(r => formasDe(r).some(p => p.forma === MD)).length;
  return { por, total: cent(total), recebido: cent(total - md), md, mdN, taxa: cent(taxa), couvert: cent(couvert), desconto: cent(desconto), n: regs.length };
}
function abrirTurno() {
  const fundo = Math.max(0, num(S.caixaForm && S.caixaForm.v) || 0);
  gravar([{ op: "set", p: "dados/turno", d: { aberto: true, abertoEm: Date.now(), fundo, por: S.nome || "", dia: hoje() } }], "Caixa aberto");
  S.caixaForm = null; render();
}
function movCaixa(tipo) {
  const v = num(S.caixaForm && S.caixaForm.v);
  if (!(v > 0)) { toast("Digite o valor."); return }
  gravar([{ op: "set", p: "caixamov/" + uid(), d: { t: Date.now(), dia: hoje(), tipo, valor: cent(v), motivo: String(S.caixaForm.motivo || "").slice(0, 80), por: S.nome || "", turno: S.turno && S.turno.abertoEm || 0 } }],
    tipo === "sangria" ? "Sangria registrada" : "Reforço registrado");
  S.caixaForm = null; render();
}
async function prepararFechamento() {
  const t = S.turno; if (!t || !t.aberto) return;
  S.caixaForm = { tipo: "fechar", v: "", carregando: true }; render();
  try {
    const desde = diaDe(t.abertoEm);
    const [vendas, movs] = await Promise.all([banco.lerColecao("fechadas", [["dia", ">=", desde]]), banco.lerColecao("caixamov", [["dia", ">=", desde]])]);
    const v = vendas.filter(r => r.fechadaEm >= t.abertoEm), m = movs.filter(x => x.t >= t.abertoEm);
    const res = resumoVendas(v);
    const sangria = cent(m.filter(x => x.tipo === "sangria").reduce((s, x) => s + x.valor, 0));
    const reforco = cent(m.filter(x => x.tipo === "reforco").reduce((s, x) => s + x.valor, 0));
    S.caixaForm = { tipo: "fechar", v: "", res, sangria, reforco, esperado: cent((t.fundo || 0) + (res.por.Dinheiro || 0) + dinParciaisAbertos(t.abertoEm) + reforco - sangria) };
  } catch (e) { S.caixaForm = null; toast("Não consegui juntar as vendas do turno.") }
  render();
}
async function fecharTurno() {
  const f = S.caixaForm, t = S.turno; if (!f || !f.res || !t) return;
  const contado = num(f.v);
  if (!(contado >= 0)) { toast("Digite quanto tem de dinheiro na gaveta."); return }
  if (Object.values(S.abertas).some(c => c.tipo !== "func" && itensDe(c).length) && !confirm("Ainda tem mesas ou comandas abertas. Elas continuam abertas para o próximo caixa. Fechar o caixa mesmo assim?")) return;
  const reg = { dia: diaDe(t.abertoEm), abertoEm: t.abertoEm, fechadoEm: Date.now(), fundo: t.fundo || 0, abriu: t.por || "", fechou: S.nome || "",
    vendas: f.res.por, total: f.res.total, atendimentos: f.res.n, taxa: f.res.taxa, couvert: f.res.couvert, desconto: f.res.desconto,
    sangria: f.sangria, reforco: f.reforco, esperado: f.esperado, contado: cent(contado), diferenca: cent(contado - f.esperado) };
  gravar([{ op: "set", p: "turnos/" + uid(), d: reg }, { op: "set", p: "dados/turno", d: { aberto: false, fechadoEm: Date.now() } }, ...(usaLiberacao() ? opsBloquearTodos() : [])]);
  S.caixaForm = null; render();
  imprimirFechamento(reg);
  setTimeout(() => banco.backup && banco.backup("fechamento").catch(() => { }), 1500);
  toast(reg.diferenca === 0 ? "Caixa fechado. Bateu certinho!" : "Caixa fechado. Diferença de " + brl(reg.diferenca), 5000);
}

/* ---------- PIN do caixa ---------- */
async function hashPin(pin) {
  const dados = new TextEncoder().encode("mestre-espetinho:" + (S.usuario && S.usuario.uid) + ":" + pin);
  if (crypto.subtle) { const h = await crypto.subtle.digest("SHA-256", dados); return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, "0")).join("") }
  let h = 0; for (const b of dados) h = (h * 31 + b) >>> 0; return "s" + h; // navegador antigo sem https
}
const LIBERADO_HORAS = 14;
function caixaJaLiberado() { const t = +lerLocal("me_caixa_ate") || 0; return t > Date.now() }

/* ---------- liberação dos garçons pelo caixa ---------- */
// Cada celular de atendente pede liberação; só lança pedidos depois que o caixa toca em Liberar.
// A liberação vale até o fim do dia do espetinho (5h da manhã) ou até o caixa bloquear / fechar o caixa.
const regGarcom = id => (S.garcons || {})[id];
const liberadoAqui = () => { const g = regGarcom(APARELHO); return !!(g && g.ok && g.dia === hoje()) };
const garcomTravado = () => S.papel === "garcom" && usaLiberacao() && !liberadoAqui();
let pedidoEnviado = "";
function pedirLiberacao(forcar) {
  if (S.garcons == null) return; // ainda carregando
  const g = regGarcom(APARELHO); const chave = hoje() + "|" + (S.nome || "");
  if (!forcar && g && g.dia === hoje() && (g.nome || "") === (S.nome || "")) return;
  if (!forcar && pedidoEnviado === chave) return;
  pedidoEnviado = chave;
  gravar([{ op: "set", p: "dados/garcons", d: { [APARELHO]: { nome: S.nome || "", papel: S.papel || "garcom", pediu: Date.now(), dia: hoje(), ok: false, por: "" } } }]);
}
function liberarGarcom(id, ok) {
  gravar([{ op: "set", p: "dados/garcons", d: { [id]: { ok: !!ok, dia: hoje(), por: S.nome || "", em: Date.now() } } }], ok ? "Celular liberado" : "Celular bloqueado");
}
function opsBloquearTodos() {
  const d = {};
  for (const [id, g] of Object.entries(S.garcons || {})) { if (g && g.dia !== hoje() && !g.ok) d[id] = DEL; else if (g && g.ok) d[id] = { ok: false, em: Date.now(), por: S.nome || "" } }
  return Object.keys(d).length ? [{ op: "set", p: "dados/garcons", d }] : [];
}
/* situação de um celular: "lib" liberado, "pede" pedindo liberação, "bloq" bloqueado */
const sitGarcom = g => !g ? "bloq" : g.ok && g.dia === hoje() ? "lib" : g.dia === hoje() && g.pediu && g.pediu > (g.em || 0) ? "pede" : "bloq";
const todosGarcons = () => Object.entries(S.garcons || {}).filter(([, g]) => g && typeof g === "object").map(([id, g]) => ({ id, ...g, sit: sitGarcom(g) }))
  .sort((a, b) => ({ pede: 0, lib: 1, bloq: 2 }[a.sit] - { pede: 0, lib: 1, bloq: 2 }[b.sit]) || (a.nome || "").localeCompare(b.nome || ""));
function opsLiberarTodos() {
  const d = {};
  for (const g of todosGarcons()) if (g.sit !== "lib" && g.dia === hoje()) d[g.id] = { ok: true, dia: hoje(), por: S.nome || "", em: Date.now() };
  return Object.keys(d).length ? [{ op: "set", p: "dados/garcons", d }] : [];
}
function chipCelulares() {
  if (!ehCaixa() || !usaLiberacao() || S.garcons == null) return "";
  const L = todosGarcons(); const uso = L.filter(g => g.sit === "lib").length, pede = L.filter(g => g.sit === "pede").length;
  return `<button class="chip cel-chip${pede ? " pede" : ""}" data-act="celAbrir"><svg><use href="#i-celular"/></svg>Celulares <b class="num">${uso} em uso</b>${pede ? `<b class="num pd">${pede} pedindo</b>` : ""}</button>`;
}
function modalCelulares() {
  if (!S.celModal || !ehCaixa()) return "";
  const L = todosGarcons().filter(g => g.dia === hoje());
  const papel = g => ({ garcom: "Garçom" })[g.papel] || "Garçom";
  return `<div class="veu" data-act="celFechar"></div>
  <section class="cel-modal cartao" role="dialog" aria-label="Celulares dos funcionários">
    <button class="fechar" data-act="celFechar" aria-label="Fechar">×</button>
    <h2>Celulares dos funcionários</h2>
    <p class="cel-dica">Toque em <b>Bloquear agora</b> e o celular para na hora: o funcionário não consegue mais lançar nada até o caixa liberar de novo.</p>
    <div class="cel-caixa"><h3>Celulares de hoje <span class="cel-n num">${L.length}</span></h3>
    ${L.length ? L.map(g => `<div class="cel-l"><div><b>${esc(g.nome || "Sem nome")}</b>
        <small>${papel(g)}${g.pediu ? " · pediu às " + hora(g.pediu) : ""}</small>
        <small class="${g.sit}">${g.sit === "lib" ? "Liberado por " + esc((g.por || "caixa").toUpperCase()) : g.sit === "pede" ? "Esperando liberação" : "Bloqueado" + (g.por ? " por " + esc(g.por.toUpperCase()) : "")}</small></div>
      ${g.sit === "lib" ? `<button class="btn perigo" data-act="bloqGarcom" data-id="${esc(g.id)}">Bloquear agora</button>` : `<button class="btn ouro" data-act="libGarcom" data-id="${esc(g.id)}">Liberar</button>`}</div>`).join("")
      : `<p class="mini" style="text-align:center">Nenhum celular hoje. Quando o garçom abrir o aplicativo, ele aparece aqui para você liberar.</p>`}</div>
  </section>`;
}
const garconsHoje = () => Object.entries(S.garcons || {}).filter(([, g]) => g && g.dia === hoje()).map(([id, g]) => ({ id, ...g })).sort((a, b) => (a.nome || "").localeCompare(b.nome || ""));
function telaAguardando() {
  pedirLiberacao();
  const g = regGarcom(APARELHO);
  return `<div class="login-fundo"><div class="login cartao">
    ${S.logo ? `<img class="login-logo" src="${S.logo}" alt="">` : `<svg class="login-marca" viewBox="0 0 24 24"><use href="#i-caixa"/></svg>`}
    <h2>Aguardando o caixa</h2>
    <p>${S.nome ? `Olá, <b>${esc(S.nome)}</b>. ` : ""}Este celular só lança pedidos depois que o <b>caixa liberar</b>.</p>
    <div class="aviso amarelo" style="margin:0"><span>${S.garcons == null ? "Conferindo…" : sitGarcom(g) === "pede" ? "Pedido enviado. Peça para o caixa tocar em <b>Liberar</b>." : g && g.dia === hoje() && g.em ? "O caixa bloqueou este celular. Toque em <b>Pedir liberação</b>." : "Enviando o pedido para o caixa…"}</span></div>
    ${!S.online ? `<div class="aviso perigo" style="margin:0"><span>Sem internet. O caixa só recebe o pedido quando a internet voltar.</span></div>` : ""}
    <button class="btn ouro bloco" data-act="pedirLib">Pedir liberação</button>
    <button class="btn limpo bloco" data-act="trocarPapel">Trocar função ou nome</button>
  </div></div>`;
}
function blocoGarcons(soPedidos) {
  if (!ehCaixa() || !usaLiberacao() || S.garcons == null) return "";
  const L = garconsHoje().map(g => ({ ...g, sit: sitGarcom(g) })); const pend = L.filter(g => g.sit === "pede");
  if (soPedidos) return pend.map(g => `<div class="aviso amarelo"><span><b>${esc(g.nome || "Atendente sem nome")}</b> está pedindo para usar o aplicativo.</span><button class="btn peq ouro" data-act="libGarcom" data-id="${esc(g.id)}">Liberar</button></div>`).join("");
  return `<div class="cartao garcons"><div class="garcons-topo"><b>Celulares dos garçons</b><button class="btn peq" data-act="view" data-v="garcons">Abrir painel</button><small>Só lançam pedidos depois que você libera. Vale até o fim do dia ou até fechar o caixa.</small>
    ${L.some(g => g.sit === "lib") ? `<button class="btn peq limpo" data-act="bloqTodos">Bloquear todos</button>` : ""}</div>
    ${L.length ? L.map(g => `<div class="garcom-l"><span class="pt ${g.sit === "lib" ? "ok" : g.sit === "pede" ? "esp" : "bl"}"></span><b>${esc(g.nome || "Sem nome")}</b><small>${g.sit === "lib" ? "Liberado" + (g.em ? " às " + hora(g.em) : "") : g.sit === "pede" ? "Pedindo liberação" + (g.pediu ? " desde " + hora(g.pediu) : "") : "Bloqueado"}</small>
      ${g.sit === "lib" ? `<button class="btn peq" data-act="bloqGarcom" data-id="${esc(g.id)}">Bloquear</button>` : `<button class="btn peq ouro" data-act="libGarcom" data-id="${esc(g.id)}">Liberar</button>`}</div>`).join("")
      : `<p class="mini" style="margin:6px 0 0">Nenhum garçom pediu hoje. Quando o garçom abrir o aplicativo, o pedido aparece aqui.</p>`}</div>`;
}

/* ---------- conexão com a nuvem ---------- */
function pararOuvir() { for (const k of Object.keys(desligar)) { if (desligar[k]) { desligar[k](); desligar[k] = null } } }
function ouvirLoja() {
  pararOuvir();
  S.lojaPronta = false; S.loja = null; S.abertas = {}; S.estoque = {};
  desligar.loja = banco.ouvirDoc("", (d, meta) => {
    if (meta && meta.erro) { S.err = "Sem permissão para abrir os dados desta conta."; render(); return }
    if (!d) { if (!meta || !meta.doCache) criarLoja(); return }
    S.loja = d; S.lojaPronta = true; S.err = ""; marca(); render();
  });
  desligar.abertas = banco.ouvirColecao("abertas", null, (lista, meta) => {
    S.abertas = Object.fromEntries(lista.map(c => [c.id, { ...c, status: c.status || "aberta", abertaEm: c.abertaEm || Math.min(...itensDe(c).map(i => i.t), Date.now()) }]));
    estadoConexao(meta); verificarProntos(); render();
  });
  desligar.estoque = banco.ouvirDoc("dados/estoque", d => { S.estoque = d || {}; render() });
  S.garcons = null; desligar.garcons = banco.ouvirDoc("dados/garcons", d => { S.garcons = d || {}; if (garcomTravado()) { S.open = null } render() });
  desligar.logo = banco.ouvirDoc("dados/logo", d => { S.logo = d && d.img ? d.img : null; marca(); render() });
  desligar.turno = banco.ouvirDoc("dados/turno", d => { S.turno = d; render() });
  desligar.haver = banco.ouvirDoc("dados/haver", d => { S.haver = d || {}; render() });
  desligar.hoje = banco.ouvirColecao("fechadas", [["dia", "==", hoje()]], lista => { S.fechadasHoje = lista; if (S.dia === hoje()) S.fechadas = lista.slice().sort((a, b) => b.fechadaEm - a.fechadaEm); render() });
  desligar.consumo = banco.ouvirColecao("consumos", [["dia", "==", hoje()]], lista => { S.consumosHoje = lista; render() });
  desligar.cxmov = banco.ouvirColecao("caixamov", [["dia", ">=", somaDias(hoje(), -1)]], lista => { S.caixamovHoje = lista.sort((a, b) => b.t - a.t); render() });
}
function estadoConexao(meta) { if (meta) S.pendente = !!meta.pendente }
function ouvirDia() {
  if (desligar.fechadas) { desligar.fechadas(); desligar.fechadas = null }
  if (S.dia === hoje()) { S.fechadas = S.fechadasHoje.slice().sort((a, b) => b.fechadaEm - a.fechadaEm); render(); return }
  desligar.fechadas = banco.ouvirColecao("fechadas", [["dia", "==", S.dia]], lista => { S.fechadas = lista.sort((a, b) => b.fechadaEm - a.fechadaEm); render() });
}
function criarLoja() {
  if (criarLoja.feito) return; criarLoja.feito = true;
  const fim = Date.now() + (M.diasTeste || 7) * DIA;
  banco.aplicar([{ op: "set", p: "", d: { config: { ...CFG_PADRAO, produtos: CARDAPIO_INICIAL }, licenca: { plano: "teste", fim }, email: (S.usuario && S.usuario.email) || "", criadaEm: Date.now() } }])
    .catch(e => toast(msgErro(e)));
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
    side.innerHTML = `<img src="${lg}" alt="Logo ${nome}"><div><b>${nome}</b><small><svg><use href="#i-marca"/></svg>${NOME_APP}</small></div>`;
    topo.innerHTML = `<img src="${lg}" alt=""><b>${nome}</b><small>${NOME_APP}</small>`;
  } else {
    side.className = "logo";
    side.innerHTML = `<svg class="marca" viewBox="0 0 48 48" aria-hidden="true"><use href="#i-marca"/></svg><div><b>${nome}</b><small>${NOME_APP}</small></div>`;
    topo.innerHTML = `<svg viewBox="0 0 48 48" aria-hidden="true"><use href="#i-marca"/></svg><b>${nome}</b>`;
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
/* sabores/opções: "Limão 18; Morango 20" -> [{nome, preco}] */
function saboresDe(p) {
  return String(p && p.sabores || "").split(/[;\n]/).map(t => t.trim()).filter(Boolean).map(t => {
    const m = t.match(/^(.*?)[\s=:-]*R?\$?\s*(\d+(?:[.,]\d{1,2})?)$/);
    return m && m[1].trim() ? { nome: m[1].trim(), preco: +m[2].replace(",", ".") } : { nome: t, preco: precoAgora(p) };
  });
}
function obsAtual(p) { return [setoresDoProd(p).includes("churrasqueira") ? S.ponto : "", S.obs.trim()].filter(Boolean).join(" · ") }
function lancar(p) {
  { const falta = faltaEstoque(p); if (falta) { toast(falta); return } }
  if (p.unidade === "kg") { S.peso = { pid: p.id, g: "" }; render(); return }
  if (saboresDe(p).length) { S.sabor = p.id; render(); return }
  addItem(S.open, p, { obs: obsAtual(p) });
}
function lancarSabor(i) {
  const p = prod(S.sabor); const sb = saboresDe(p)[i]; if (!p || !sb) return;
  const slug = sb.nome.toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, "-").slice(0, 30);
  addItem(S.open, { ...p, id: p.id + "~" + slug, nome: p.nome + " – " + sb.nome }, { obs: obsAtual(p), preco: sb.preco });
  S.sabor = null; render();
}
function viewSabor(p) {
  return `<div class="peso"><p class="rotulo">${esc(p.nome)}: escolha a opção</p>
    <div class="sabores">${saboresDe(p).map((sb, i) => `<button class="prod" data-act="sabor" data-i="${i}"><b>${esc(sb.nome)}</b><span class="num">${brl(sb.preco)}</span></button>`).join("")}</div>
    <div class="linha"><button class="btn" data-act="saborCancelar">Voltar</button></div></div>`;
}
function lancarPeso() {
  const g = parseInt(S.peso.g || "0", 10);
  if (!(g > 0)) { toast("Digite o peso em gramas."); return }
  const p = prod(S.peso.pid); S.peso = null; render();
  if (p) addItem(S.open, p, { gramas: g, obs: obsAtual(p) });
}
function fecharPainel() { S.sabor = null; S.open = null; S.closing = null; S.confirmCancel = false; S.transf = null; S.cliForm = null; S.peso = null; S.q = ""; S.cat = "Todas"; S.ponto = ""; S.obs = ""; S.editObs = null; render() }

/* ---------- cupom e planilhas ---------- */
function imprimir(reg) {
  const nome = cfg().nome || NOME_APP;
  const pags = reg.pagamentos && reg.pagamentos.length ? reg.pagamentos : reg.pagamento ? [{ forma: reg.pagamento, valor: reg.total }] : [];
  document.getElementById("cupom").innerHTML = `${S.logo ? `<img class="clogo" src="${S.logo}" alt="">` : ""}<h3>${esc(nome)}</h3>
  <p>${nomeTipo(reg.tipo)} ${reg.n}${reg.cliente ? " · " + esc(reg.cliente) : ""} · ${new Date(reg.fechadaEm || Date.now()).toLocaleString("pt-BR")}</p><hr>
  <table>${reg.itens.map(i => `<tr><td>${i.un === "kg" ? gTxt(i.qtd) : i.qtd + "x"} ${esc(i.nome)}${i.obs ? `<br><small>${esc(i.obs)}</small>` : ""}${i.un === "kg" ? `<br><small>${brl(i.preco)}/kg</small>` : ""}</td><td class="r">${brl(totalItem(i))}</td></tr>`).join("")}</table><hr>
  <table>${reg.subtotal != null && reg.subtotal !== reg.total ? `<tr><td>Subtotal</td><td class="r">${brl(reg.subtotal)}</td></tr>` : ""}
  ${reg.desconto > 0 ? `<tr><td>Desconto</td><td class="r">- ${brl(reg.desconto)}</td></tr>` : ""}
  ${reg.taxa > 0 ? `<tr><td>Serviço (${String(reg.taxaPct).replace(".", ",")}%)</td><td class="r">${brl(reg.taxa)}</td></tr>` : ""}
  ${reg.couvert > 0 ? `<tr><td>Couvert (${reg.pessoas}x)</td><td class="r">${brl(reg.couvert)}</td></tr>` : ""}
  <tr><td><b>TOTAL</b></td><td class="r"><b>${brl(reg.total)}</b></td></tr>
  ${(reg.pagamentos || []).filter(p => p.parcial).map(p => `<tr><td>Haver na comanda${p.nome ? " (" + esc(p.nome) + ")" : ""} · ${esc(p.forma)}</td><td class="r">${brl(p.valor)}</td></tr>`).join("")}
  ${(reg.pagamentos || []).filter(p => p.haver).map(p => `<tr><td>Pago com haver do cliente</td><td class="r">${brl(p.valor)}</td></tr>`).join("")}
  ${reg.trocoHaver > 0 ? `<tr><td>Troco guardado como haver${reg.haverDe ? " (" + esc(reg.haverDe) + ")" : ""}</td><td class="r">${brl(reg.trocoHaver)}</td></tr>` : ""}
  ${reg.pessoas > 1 ? `<tr><td>Dividido por ${reg.pessoas}</td><td class="r">${brl(reg.total / reg.pessoas)} cada</td></tr>` : ""}
  ${pags.map(p => `<tr><td>${esc(p.forma)}</td><td class="r">${brl(p.valor)}</td></tr>`).join("")}
  ${reg.troco > 0 ? `<tr><td>Troco</td><td class="r">${brl(reg.troco)}</td></tr>` : ""}</table>
  <p class="c">Obrigado e volte sempre!<br><small>Não é documento fiscal</small></p>`;
  window.print();
}
function imprimirFechamento(r) {
  document.getElementById("cupom").innerHTML = `<h3>${esc(cfg().nome || NOME_APP)}</h3><p>Fechamento de caixa<br>${new Date(r.abertoEm).toLocaleString("pt-BR")} até ${new Date(r.fechadoEm).toLocaleString("pt-BR")}</p><hr>
  <table>${Object.entries(r.vendas).filter(([, v]) => v).map(([f, v]) => `<tr><td>${esc(f)}</td><td class="r">${brl(v)}</td></tr>`).join("")}
  <tr><td><b>Total vendido</b></td><td class="r"><b>${brl(r.total)}</b></td></tr><tr><td>Atendimentos</td><td class="r">${r.atendimentos}</td></tr>
  ${r.taxa ? `<tr><td>Serviço</td><td class="r">${brl(r.taxa)}</td></tr>` : ""}${r.couvert ? `<tr><td>Couvert</td><td class="r">${brl(r.couvert)}</td></tr>` : ""}${r.desconto ? `<tr><td>Descontos</td><td class="r">${brl(r.desconto)}</td></tr>` : ""}</table><hr>
  <table><tr><td>Fundo de troco</td><td class="r">${brl(r.fundo)}</td></tr><tr><td>Dinheiro vendido</td><td class="r">${brl(r.vendas.Dinheiro || 0)}</td></tr>
  <tr><td>Reforços</td><td class="r">${brl(r.reforco)}</td></tr><tr><td>Sangrias</td><td class="r">- ${brl(r.sangria)}</td></tr>
  <tr><td><b>Esperado na gaveta</b></td><td class="r"><b>${brl(r.esperado)}</b></td></tr><tr><td>Contado</td><td class="r">${brl(r.contado)}</td></tr>
  <tr><td><b>Diferença</b></td><td class="r"><b>${brl(r.diferenca)}</b></td></tr></table>
  <p class="c">Aberto por ${esc(r.abriu || "-")} · fechado por ${esc(r.fechou || "-")}</p>`;
  window.print();
}
const csvCampo = s => '"' + String(s ?? "").replace(/"/g, '""') + '"';
const brlCsv = v => (Math.round(v * 100) / 100).toFixed(2).replace(".", ",");
const descreverItem = i => (i.un === "kg" ? Math.round(i.qtd * 1000) + "g " : i.qtd + "x ") + i.nome + (i.obs ? " (" + i.obs + ")" : "");
function livroCaixa(registros, titulo) {
  const L = [csvCampo(titulo), "", ["Data", "Hora", "Turno", "Comanda", "Cliente", "Itens", "Pagamento", "Desconto (R$)", "Serviço (R$)", "Couvert (R$)", "Valor (R$)"].map(csvCampo).join(";")];
  for (const r of registros.slice().sort((a, b) => a.fechadaEm - b.fechadaEm)) {
    const d = new Date(r.fechadaEm);
    L.push([dataBR(dataISO(d)), d.toTimeString().slice(0, 5), periodoDe(r) === "noite" ? "Noite" : "Dia", nomeTipo(r.tipo) + " " + r.n, r.cliente || "", r.itens.map(descreverItem).join(", "),
      formasDe(r).map(p => p.forma + " " + brlCsv(p.valor)).join(" + "), brlCsv(r.desconto || 0), brlCsv(r.taxa || 0), brlCsv(r.couvert || 0), brlCsv(r.total)].map(csvCampo).join(";"));
  }
  const res = resumoVendas(registros);
  L.push("", csvCampo("RESUMO"));
  for (const [p, v] of Object.entries(res.por)) if (v) L.push([p, brlCsv(v)].map(csvCampo).join(";"));
  L.push(["Serviço (já somado)", brlCsv(res.taxa)].map(csvCampo).join(";"), ["Couvert (já somado)", brlCsv(res.couvert)].map(csvCampo).join(";"),
    ["Descontos dados", brlCsv(res.desconto)].map(csvCampo).join(";"), ...(res.md ? [["Recebido no caixa (sem Mais Delivery)", brlCsv(res.recebido)].map(csvCampo).join(";"), ["Mais Delivery (a receber)", brlCsv(res.md)].map(csvCampo).join(";")] : []), ["TOTAL", brlCsv(res.total)].map(csvCampo).join(";"), ["Atendimentos", String(res.n)].map(csvCampo).join(";"));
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
  } catch (e) { toast("Precisa de internet para juntar as vendas.") }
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
    <svg class="login-marca" viewBox="0 0 48 48"><use href="#i-marca"/></svg>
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
  const usa = setoresEmUso();
  const op = (p, t, d, ic) => `<button class="papel cartao" data-act="papel" data-p="${p}"><svg><use href="#${ic}"/></svg><b>${t}</b><span>${d}</span></button>`;
  return `<div class="login-fundo"><div class="papeis">
    ${S.logo ? `<img class="login-logo" src="${S.logo}" alt="">` : `<svg class="login-marca" viewBox="0 0 48 48"><use href="#i-marca"/></svg>`}
    <h2>${esc(cfg().nome || NOME_APP)}</h2>
    <label class="campo nome-aparelho">Seu nome (aparece nos pedidos e nos relatórios)<input id="nomeAparelho" value="${esc(S.nome)}" maxlength="24" placeholder="Ex.: Hudson" autocomplete="off" list="listaFuncNomes"></label>
    <datalist id="listaFuncNomes">${(cfg().funcionarios || []).map(f => `<option value="${esc(f.nome)}">`).join("")}</datalist>
    <p>Este aparelho vai ser usado como:</p>
    ${op("garcom", "Atendente", "Lança os pedidos nas mesas e no balcão.", "i-mesa")}
    ${op("churrasqueira", "Churrasqueira", "Mostra o que vai para a brasa. Fica perto da churrasqueira.", "i-fogo")}
    ${usa.includes("cozinha") ? op("cozinha", "Cozinha", "Mostra as porções e jantinhas para preparar. Avisa o garçom quando fica pronto.", "i-panela") : ""}
    ${usa.includes("bar") ? op("bar", "Bar", "Mostra os drinques para preparar. Avisa o garçom quando fica pronto.", "i-copo") : ""}
    ${op("caixa", "Caixa", "Fecha as contas, abre e fecha o caixa, vê relatórios, estoque e cardápio. Pede o PIN.", "i-caixa")}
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
    <button class="btn limpo bloco" data-act="trocarPapel">Usar como atendente, churrasqueira, cozinha ou bar</button>
    ${temPin ? `<small class="login-dica">Esqueceu o PIN? Saia da conta e entre de novo com o e-mail e a senha do espetinho: o sistema pede um PIN novo.</small>` : ""}
  </div></div>`;
}
async function confirmarPin() {
  const P = S.pin; P.erro = "";
  const temPin = !!(S.loja && S.loja.pin);
  if (temPin) {
    if ((await hashPin(P.v)) === S.loja.pin) liberarCaixa();
    else { P.erro = "PIN incorreto."; P.v = "" }
  } else if (P.etapa === 1) {
    if (P.v.length < 4) P.erro = "O PIN precisa ter pelo menos 4 números."; else P.etapa = 2;
  } else {
    if (P.v !== P.v2) { P.erro = "Os dois PINs não são iguais. Comece de novo."; P.v = P.v2 = ""; P.etapa = 1 }
    else { gravar([{ op: "set", p: "", d: { pin: await hashPin(P.v) } }]); liberarCaixa(); toast("PIN do caixa criado") }
  }
  render();
}
function liberarCaixa() { S.caixaLiberado = true; S.pin = { v: "", v2: "", etapa: 1, erro: "" }; guardar("me_caixa_ate", String(Date.now() + LIBERADO_HORAS * 3600000)); S.view = "mesas";
  if (!(S.turno && S.turno.aberto)) { S.view = "caixa"; S.dia = hoje(); S.caixaForm = { tipo: "abrir", v: "", motivo: "" }; setTimeout(() => document.getElementById("cxValor")?.focus(), 80) } }
function bloquearCaixa() { S.caixaLiberado = false; guardar("me_caixa_ate", null); S.open = null; render() }

/* ---------- telas: trabalho ---------- */
const TITULOS = { mesas: "Salão", fichas: "Balcão", grelha: "Churrasqueira", cozinha: "Cozinha", bar: "Bar", caixa: "Caixa", relatorios: "Relatórios", func: "Funcionários", estoque: "Estoque", cardapio: "Cardápio", config: "Ajustes" };

function grade(tipo) {
  const qtd = tipo === "mesa" ? cfg().numMesas : cfg().numFichas;
  let h = "";
  for (let n = 1; n <= qtd; n++) {
    const c0 = S.abertas[tipo + "-" + n]; const its = itensDe(c0); const c = its.length ? c0 : null;
    const st = !c ? "livre" : c.status === "conta" ? "conta" : "occ";
    const preparo = its.reduce((s, i) => s + pendente(i), 0);
    h += `<button class="mesa ${st}" data-act="abrir" data-k="${tipo}-${n}" aria-label="${nomeTipo(tipo)} ${n}">
      <span class="rot">${!c ? (c0 && c0.cliente ? "Aguardando" : "Livre") : c.status === "conta" ? "Conta" : "Ocupada"}</span><span class="n num">${n}</span>
      ${c ? `${c.cliente ? `<span class="cli">${esc(c.cliente)}</span>` : ""}<span class="val num">${brl(totalDe(c))}</span>${pagoAntes(c) ? `<span class="info num">haver ${brl(pagoAntes(c))}</span>` : ""}<span class="info num">${its.length} ${its.length === 1 ? "item" : "itens"} · ${minutos(c.abertaEm)}</span>` : ""}
      ${!c && c0 && c0.cliente ? `<span class="cli">${esc(c0.cliente)}</span>` : ""}
      ${preparo ? `<span class="brasa-tag" title="Itens em preparo"><svg><use href="#i-panela"/></svg>${preparo}</span>` : ""}</button>`;
  }
  return h ? `<div class="grade${usaCoresMesa() ? " cores" : ""}">${h}</div>` : `<div class="vazio">Nenhuma ${tipo === "mesa" ? "mesa" : "comanda de balcão"} configurada. Ajuste a quantidade em Ajustes.</div>`;
}
function viewGrade(tipo) {
  const abertas = Object.values(S.abertas).filter(c => c.tipo === tipo && itensDe(c).length);
  const conta = abertas.filter(c => c.status === "conta").length;
  const aberto = abertas.reduce((s, c) => s + totalDe(c), 0);
  return `<div class="resumo"><span class="chip"><b class="num">${abertas.length}</b> abertas</span>
    <span class="chip"><b class="num">${conta}</b> pediram a conta</span>${ehCaixa() ? `<span class="chip"><b class="num">${brl(aberto)}</b> em aberto</span>` : ""}
    ${chipCelulares()}<span class="legenda chip" style="border-style:dashed"><span><i style="--c:${usaCoresMesa() ? "var(--livre-cor)" : "var(--line2)"}"></i>Livre</span><span><i style="--c:${usaCoresMesa() ? "var(--ocup-cor)" : "var(--occ)"}"></i>Ocupada</span><span><i style="--c:var(--conta)"></i>Conta</span></span></div>
  ${S.ultimo && ehCaixa() ? `<div class="ultima cartao"><span>Última conta: <b>${nomeTipo(S.ultimo.tipo)} ${S.ultimo.n}</b> · <b class="num">${brl(S.ultimo.total)}</b> no ${esc(S.ultimo.pagamento)}${S.ultimo.troco > 0 ? ` · troco <b class="num">${brl(S.ultimo.troco)}</b>` : ""}</span>
    <button class="btn peq" data-act="printUlt">Imprimir cupom</button><button class="btn limpo peq" data-act="limparUlt">Dispensar</button></div>` : ""}
  ${grade(tipo)}`;
}

/* ---------- cozinha, bar e churrasqueira ---------- */
function filaSetor(setor) {
  const grupos = [];
  for (const [key, c] of Object.entries(S.abertas)) {
    const its = itensDe(c).filter(i => pendNo(i, setor) > 0);
    if (!its.length) continue;
    grupos.push({ key, c, its, desde: Math.min(...its.map(i => (setor === i.s2 ? i.tf2 : i.tf) || i.t)), qtd: its.reduce((s, i) => s + (i.un === "kg" ? 1 : pendNo(i, setor)), 0) });
  }
  return grupos.sort((a, b) => a.desde - b.desde);
}
S.somLigado = lerLocal("me_som") !== "0";
let somCtx = null; const ultimaFila = {};
function bip() {
  try {
    somCtx = somCtx || new (window.AudioContext || window.webkitAudioContext)();
    if (somCtx.state === "suspended") somCtx.resume();
    const ctx = somCtx, t0 = ctx.currentTime + 0.02;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18; comp.knee.value = 6; comp.ratio.value = 8; comp.attack.value = 0.002; comp.release.value = 0.25;
    const mestre = ctx.createGain(); mestre.gain.value = 1.6;
    comp.connect(mestre).connect(ctx.destination);
    const PARCIAIS = [[1, 1, 1.6], [2.0, 0.6, 1.2], [2.76, 0.45, 0.9], [5.4, 0.25, 0.5], [8.93, 0.12, 0.3]];
    const badalada = (t, f) => {
      for (const [m, v, d] of PARCIAIS) {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = "sine"; o.frequency.value = f * m;
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
        o.connect(g).connect(comp); o.start(t); o.stop(t + d + 0.05);
      }
    };
    badalada(t0, 880); badalada(t0 + 0.45, 880); badalada(t0 + 0.9, 1046.5);
    if (navigator.vibrate) navigator.vibrate([400, 150, 400, 150, 600]);
  } catch (e) { }
}
function avisarSom(setor, n) {
  if (!S.lojaPronta) return;
  const ant = ultimaFila[setor];
  if (ant != null && n > ant && S.somLigado && (setorDoAparelho() === setor || S.view === SETORES[setor].view)) bip();
  ultimaFila[setor] = n;
}
function viewSetor(setor) {
  const ST = SETORES[setor]; const fila = filaSetor(setor);
  const total = fila.reduce((s, g) => s + g.qtd, 0);
  const cor = t => { const m = (Date.now() - t) / 60000; return m >= ST.vermelho ? "atrasado" : m >= ST.amarelo ? "demorando" : "" };
  return `<div class="resumo"><span class="chip"><b class="num">${total}</b> no preparo</span><span class="chip"><b class="num">${fila.length}</b> ${fila.length === 1 ? "pedido" : "pedidos"}</span>
    <button class="btn peq" data-act="som">${S.somLigado ? "Som de aviso: ligado" : "Som de aviso: desligado"}</button></div>
  ${fila.length ? `<div class="grelha">${fila.map(g => { const nome = nomeCom(g.c.tipo, g.c.n); return `<section class="pedido-brasa cartao ${cor(g.desde)}">
    <header><h3>${esc(nome)}${g.c.cliente ? ` <small>${esc(g.c.cliente)}</small>` : ""}</h3><span class="num tempo">${minutos(g.desde)}</span></header>
    <ul>${g.its.map(i => `<li><span class="q num">${i.un === "kg" ? gTxt(i.qtd) : pendNo(i, setor) + "×"}</span><span class="nm"><b>${esc(i.nome)}</b>${i.obs ? `<em>${esc(i.obs)}</em>` : ""}${i.por ? `<small>${esc(i.por)}</small>` : ""}</span>
      <button class="btn peq" data-act="pronto" data-k="${g.key}" data-id="${i.id}" data-s="${setor}">Pronto</button></li>`).join("")}</ul>
    ${g.its.length > 1 ? `<button class="btn ouro tudo" data-act="prontoTudo" data-k="${g.key}" data-s="${setor}" data-nome="${esc(nome)}">Tudo pronto</button>` : ""}
  </section>` }).join("")}</div>`
    : `<div class="vazio grande"><svg><use href="#${ST.icone}"/></svg><b>${ST.vazio}</b>Os pedidos aparecem aqui assim que o garçom lança. Ao tocar em Pronto, o celular do garçom vibra.</div>`}
  ${setorDoAparelho() ? `<p class="dica-som">Toque em qualquer lugar da tela uma vez para liberar o som de aviso.</p>` : ""}`;
}

/* ---------- caixa ---------- */
function blocoTurno() {
  const t = S.turno, f = S.caixaForm;
  const campo = (rot, ph) => `<label class="campo">${rot}<input id="cxValor" inputmode="decimal" value="${esc(f.v)}" placeholder="${ph}" autocomplete="off"></label>`;
  if (!t || !t.aberto) {
    if (f && f.tipo === "abrir") return `<section class="cartao turno"><h3>Abrir o caixa</h3><p>Conte o dinheiro que está na gaveta para começar o dia (o troco). No fechamento, o sistema usa esse valor para conferir a gaveta.</p>${campo("Troco inicial na gaveta (R$)", "0,00")}
      <div class="linha"><button class="btn" data-act="cxCancelar">Voltar</button><button class="btn ouro" data-act="cxAbrir">Abrir caixa</button></div></section>`;
    return `<section class="cartao turno fechado"><div><h3>Caixa fechado</h3><p>Abra o caixa com o fundo de troco no começo do expediente. No fim, o fechamento confere o dinheiro da gaveta.</p></div>
      <button class="btn ouro" data-act="cxForm" data-t="abrir">Abrir caixa</button></section>`;
  }
  const movs = S.caixamovHoje.filter(m => m.t >= t.abertoEm);
  const sang = movs.filter(m => m.tipo === "sangria").reduce((s, m) => s + m.valor, 0), ref = movs.filter(m => m.tipo === "reforco").reduce((s, m) => s + m.valor, 0);
  let corpo = "";
  if (f && f.tipo === "fundo") corpo = `<div class="cx-form">${campo("Troco inicial correto (R$)", moedaTxt(t.fundo || 0))}
    <div class="linha"><button class="btn" data-act="cxCancelar">Voltar</button><button class="btn ouro" data-act="cxFundo">Salvar troco</button></div></div>`;
  else if (f && (f.tipo === "sangria" || f.tipo === "reforco")) corpo = `<div class="cx-form">${campo(f.tipo === "sangria" ? "Valor retirado da gaveta (R$)" : "Valor colocado na gaveta (R$)", "0,00")}
    <label class="campo">Motivo (opcional)<input id="cxMotivo" value="${esc(f.motivo || "")}" maxlength="80" placeholder="${f.tipo === "sangria" ? "Ex.: pagamento do gelo" : "Ex.: mais troco"}"></label>
    <div class="linha"><button class="btn" data-act="cxCancelar">Voltar</button><button class="btn ouro" data-act="cxMov">${f.tipo === "sangria" ? "Registrar sangria" : "Registrar reforço"}</button></div></div>`;
  else if (f && f.tipo === "fechar") corpo = f.carregando ? `<p>Juntando as vendas do turno…</p>` : `<div class="cx-form">
    <table class="conf"><tr><td>Fundo de troco</td><td class="r num">${brl(t.fundo || 0)}</td></tr><tr><td>Vendas em dinheiro</td><td class="r num">${brl(f.res.por.Dinheiro || 0)}</td></tr>
    <tr><td>Reforços</td><td class="r num">${brl(f.reforco)}</td></tr><tr><td>Sangrias</td><td class="r num">- ${brl(f.sangria)}</td></tr>
    <tr class="tot"><td>Deveria ter na gaveta</td><td class="r num">${brl(f.esperado)}</td></tr></table>
    ${campo("Quanto tem de dinheiro na gaveta? (conte as notas e moedas)", "0,00")}
    ${f.v !== "" && num(f.v) >= 0 ? `<p class="dif ${cent(num(f.v) - f.esperado) === 0 ? "ok" : cent(num(f.v) - f.esperado) > 0 ? "sobra" : "falta"}">${cent(num(f.v) - f.esperado) === 0 ? "Bateu certinho" : cent(num(f.v) - f.esperado) > 0 ? "Sobrando " + brl(num(f.v) - f.esperado) : "Faltando " + brl(f.esperado - num(f.v))}</p>` : ""}
    <p class="mini">Pix ${brl(f.res.por.Pix || 0)} · Débito ${brl(f.res.por["Débito"] || 0)} · Crédito ${brl(f.res.por["Crédito"] || 0)}${f.res.md ? " · Mais Delivery " + brl(f.res.md) + " (à parte, recebe na segunda)" : ""} · Total vendido ${brl(f.res.total)} em ${f.res.n} atendimento(s)</p>
    <div class="linha"><button class="btn" data-act="cxCancelar">Voltar</button><button class="btn ouro" data-act="cxFechar">Fechar caixa e imprimir</button></div></div>`;
  return `<section class="cartao turno aberto"><div class="turno-cab"><div><h3>Caixa aberto</h3><p>Desde ${new Date(t.abertoEm).toLocaleString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}${t.por ? " · " + esc(t.por) : ""} · fundo ${brl(t.fundo || 0)}${sang ? " · sangrias " + brl(sang) : ""}${ref ? " · reforços " + brl(ref) : ""}</p></div>
    ${f ? "" : `<div class="linha"><button class="btn peq" data-act="cxForm" data-t="fundo">Corrigir troco</button><button class="btn peq" data-act="cxForm" data-t="sangria">Sangria</button><button class="btn peq" data-act="cxForm" data-t="reforco">Reforço</button><button class="btn peq ouro" data-act="cxPreFechar">Fechar caixa</button></div>`}</div>${corpo}</section>`;
}
function imprimirResumo(regs) {
  const res = resumoVendas(regs);
  document.getElementById("cupom").innerHTML = `${S.logo ? `<img class="clogo" src="${S.logo}" alt="">` : ""}<h3>${esc(cfg().nome || NOME_APP)}</h3>
  <p><b>Resumo · ${PERIODO_NOME[S.periodo]}</b><br>Caixa de ${dataBR(S.dia)} · impresso ${new Date().toLocaleString("pt-BR")}</p><hr>
  <table>${Object.entries(res.por).filter(([, v]) => v).map(([p, v]) => `<tr><td>${esc(p)}</td><td class="r">${brl(v)}</td></tr>`).join("")}
  ${res.taxa > 0 ? `<tr><td>Taxa de serviço (já somada)</td><td class="r">${brl(res.taxa)}</td></tr>` : ""}${res.couvert > 0 ? `<tr><td>Couvert (já somado)</td><td class="r">${brl(res.couvert)}</td></tr>` : ""}${res.desconto > 0 ? `<tr><td>Descontos dados</td><td class="r">${brl(res.desconto)}</td></tr>` : ""}
  <tr><td>Atendimentos</td><td class="r">${res.n}</td></tr></table><hr>
  <table>${res.md ? `<tr><td>Recebido no caixa</td><td class="r">${brl(res.recebido)}</td></tr><tr><td>Mais Delivery (a receber)</td><td class="r">${brl(res.md)}</td></tr>` : ""}<tr><td><b>TOTAL</b></td><td class="r"><b>${brl(res.total)}</b></td></tr></table><p class="c"><small>Não é documento fiscal</small></p>`;
  window.print();
}
const fechadasDoPeriodo = () => S.periodo === "todos" ? S.fechadas : S.fechadas.filter(x => periodoDe(x) === S.periodo);
function viewCaixa() {
  const todas = S.fechadas; const f = fechadasDoPeriodo(); const res = resumoVendas(f);
  const somaP = t => cent(todas.filter(x => periodoDe(x) === t).reduce((s, x) => s + x.total, 0));
  const aberto = Object.values(S.abertas).reduce((s, c) => s + totalDe(c), 0);
  return `${S.dia === hoje() ? blocoTurno() : ""}
  <div class="barra-ferr"><label class="campo">Dia <input type="date" id="dia" class="inp" value="${S.dia}" style="width:auto"></label>
    <button class="btn" data-act="livroDia">Livro caixa ${S.periodo === "todos" ? "do dia" : "do turno"}</button><button class="btn" data-act="livroMes">Livro caixa do mês</button><button class="btn" data-act="printResumo">Imprimir resumo</button></div>
  <div class="linha" style="margin-bottom:12px;max-width:none">${["todos", "dia", "noite"].map(t => `<button class="btn ${S.periodo === t ? "ouro" : ""}" data-act="periodo" data-t="${t}">${PERIODO_NOME[t]}</button>`).join("")}</div>
  <p style="color:var(--muted);margin:-4px 0 12px;font-size:13px">Dia: de ${CORTE}h às ${inicioNoite()}h · Noite: das ${inicioNoite()}h até ${CORTE}h da madrugada (conta no caixa do dia em que começou). O horário muda em Ajustes.</p>
  <div class="kpis">
    <div class="kpi cartao dest"><small>${S.periodo === "todos" ? "Total recebido" : PERIODO_NOME[S.periodo]} ${S.dia === hoje() ? "hoje" : "em " + dataBR(S.dia)}${res.md ? " (sem o Mais Delivery)" : ""}</small><b class="num">${brl(res.recebido)}</b></div>
    ${S.dia === hoje() && S.turno && S.turno.aberto ? (() => { const t = S.turno; const din = S.fechadasHoje.filter(r => r.fechadaEm >= t.abertoEm).reduce((s, r) => s + formasDe(r).filter(x => x.forma === "Dinheiro").reduce((a, x) => a + x.valor, 0), 0); const mv = S.caixamovHoje.filter(m => m.t >= t.abertoEm); const gaveta = cent((t.fundo || 0) + din + dinParciaisAbertos(t.abertoEm) + mv.filter(m => m.tipo === "reforco").reduce((a, m) => a + m.valor, 0) - mv.filter(m => m.tipo === "sangria").reduce((a, m) => a + m.valor, 0));
      return `<div class="kpi cartao"><small>Troco inicial</small><b class="num">${brl(t.fundo || 0)}</b></div><div class="kpi cartao"><small>Deve ter na gaveta agora</small><b class="num">${brl(gaveta)}</b></div>` })() : ""}
    ${S.periodo === "todos" ? `<div class="kpi cartao"><small>Turno do dia</small><b class="num">${brl(somaP("dia"))}</b></div><div class="kpi cartao"><small>Turno da noite</small><b class="num">${brl(somaP("noite"))}</b></div>` : ""}
    ${FORMAS.map(p => `<div class="kpi cartao"><small>${p}</small><b class="num">${brl(res.por[p])}</b><div class="barra"><i style="width:${res.total ? Math.round(res.por[p] / res.total * 100) : 0}%"></i></div></div>`).join("")}
    ${res.por.Haver > 0 ? `<div class="kpi cartao"><small>Pago com haver</small><b class="num">${brl(res.por.Haver)}</b></div>` : ""}
    <div class="kpi cartao"><small>Atendimentos</small><b class="num">${res.n}</b></div>
    <div class="kpi cartao"><small>Ticket médio</small><b class="num">${brl(res.n ? res.total / res.n : 0)}</b></div>
    ${res.taxa > 0 ? `<div class="kpi cartao"><small>Serviço (garçons)</small><b class="num">${brl(res.taxa)}</b></div>` : ""}
    ${res.couvert > 0 ? `<div class="kpi cartao"><small>Couvert</small><b class="num">${brl(res.couvert)}</b></div>` : ""}
    ${res.desconto > 0 ? `<div class="kpi cartao"><small>Descontos dados</small><b class="num">${brl(res.desconto)}</b></div>` : ""}
    ${S.dia === hoje() ? `<div class="kpi cartao"><small>Ainda em aberto</small><b class="num">${brl(aberto)}</b></div>` : ""}
  </div>
  ${blocoMaisDelivery(res)}
  ${S.dia === hoje() ? blocoHaver() : ""}
  <div class="secao"><h2>Contas fechadas</h2><span>${f.length} ${S.periodo === "todos" ? "no dia" : "no turno"}</span></div>
  ${f.length ? `<div class="cartao tabela"><table><thead><tr><th>Hora</th><th>Comanda</th><th>Itens</th><th>Pagamento</th><th class="r">Total</th><th></th></tr></thead><tbody>
   ${f.map(x => `<tr><td class="num">${hora(x.fechadaEm)}<br><small style="color:var(--muted)">${periodoDe(x)}</small></td><td class="nowrap"><b>${nomeTipo(x.tipo)} ${x.n}</b>${x.cliente ? `<br><small style="color:var(--muted)">${esc(x.cliente)}</small>` : ""}</td>
   <td class="it">${esc(x.itens.map(descreverItem).join(", "))}</td>
   <td class="nowrap">${formasDe(x).map(p => esc(p.forma) + (formasDe(x).length > 1 ? " " + brl(p.valor) : "")).join("<br>")}${x.troco > 0 ? `<br><small style="color:var(--muted)">troco ${brl(x.troco)}</small>` : ""}</td>
   <td class="r num nowrap"><b>${brl(x.total)}</b>${x.taxa > 0 ? `<br><small style="color:var(--muted)">serviço ${brl(x.taxa)}</small>` : ""}${x.desconto > 0 ? `<br><small style="color:var(--muted)">desc. ${brl(x.desconto)}</small>` : ""}</td><td class="r"><button class="btn peq" data-act="printF" data-i="${todas.indexOf(x)}">Cupom</button></td></tr>`).join("")}
   </tbody></table></div>` : `<div class="vazio">Nenhuma conta fechada ${S.periodo === "todos" ? "neste dia" : "neste turno"}.</div>`}`;
}

/* ---------- relatórios ---------- */
async function carregarRelatorio() {
  const R = S.rel; R.carregando = true; render();
  try {
    const regs = await banco.lerColecao("fechadas", [["dia", ">=", R.de], ["dia", "<=", R.ate]]);
    const prods = {}, garcons = {}, horas = Array(24).fill(0), dias = {}, cats = {};
    for (const r of regs) {
      dias[r.dia] = cent((dias[r.dia] || 0) + r.total);
      for (const i of r.itens || []) {
        const v = totalItem(i); const k = i.nome;
        const pr = prods[k] || (prods[k] = { nome: k, qtd: 0, valor: 0, un: i.un });
        pr.qtd = arred(pr.qtd + i.qtd); pr.valor = cent(pr.valor + v);
        const g = i.por || r.abriu || "Sem nome"; const ga = garcons[g] || (garcons[g] = { nome: g, valor: 0, itens: 0 });
        ga.valor = cent(ga.valor + v); ga.itens += i.un === "kg" ? 1 : i.qtd;
        horas[new Date(i.t || r.fechadaEm).getHours()] += v;
        const p = prod(String(i.pid).split("~")[0]); const ct = (p && p.cat) || "Outros"; cats[ct] = cent((cats[ct] || 0) + v);
      }
    }
    // serviço dividido pelos garçons na proporção do que cada um vendeu nas contas com serviço
    for (const r of regs) if (r.taxa > 0) {
      const sub = (r.itens || []).reduce((s, i) => s + totalItem(i), 0) || 1;
      for (const i of r.itens || []) { const g = i.por || r.abriu || "Sem nome"; garcons[g].servico = cent((garcons[g].servico || 0) + r.taxa * totalItem(i) / sub) }
    }
    let consumos = [];
    try { consumos = await banco.lerColecao("consumos", [["dia", ">=", R.de], ["dia", "<=", R.ate]]) } catch (e) { }
    const porFunc = {}, porItemF = {};
    for (const x of consumos) {
      const f = porFunc[x.func] || (porFunc[x.func] = { nome: x.func, vezes: 0, itens: 0, ref: 0 });
      f.vezes++; f.ref = cent(f.ref + (x.ref || 0));
      for (const i of x.itens || []) { f.itens += i.un === "kg" ? 1 : i.qtd; const it = porItemF[i.nome] || (porItemF[i.nome] = { nome: i.nome, qtd: 0, un: i.un, ref: 0 }); it.qtd = arred(it.qtd + i.qtd); it.ref = cent(it.ref + (i.ref || 0) * i.qtd) }
    }
    R.consumo = { n: consumos.length, ref: cent(consumos.reduce((s, x) => s + (x.ref || 0), 0)), func: Object.values(porFunc).sort((a, b) => b.ref - a.ref), itens: Object.values(porItemF).sort((a, b) => b.ref - a.ref) };
    R.dados = { regs, res: resumoVendas(regs), prods: Object.values(prods).sort((a, b) => b.valor - a.valor), garcons: Object.values(garcons).sort((a, b) => b.valor - a.valor), horas, dias, cats: Object.entries(cats).sort((a, b) => b[1] - a[1]) };
  } catch (e) { R.dados = null; toast("Precisa de internet para juntar as vendas.") }
  R.carregando = false; render();
}
function viewRelatorios() {
  const R = S.rel, D = R.dados;
  const atalho = (t, de, ate) => `<button class="btn peq${R.de === de && R.ate === ate ? " ouro" : ""}" data-act="relPeriodo" data-de="${de}" data-ate="${ate}">${t}</button>`;
  const h = hoje(), mes = h.slice(0, 8) + "01";
  const [a, m] = h.split("-").map(Number); const mesAnt = dataISO(new Date(a, m - 2, 1)), fimMesAnt = dataISO(new Date(a, m - 1, 0));
  let corpo;
  if (R.carregando) corpo = `<div class="vazio">Juntando as vendas…</div>`;
  else if (!D) corpo = `<div class="vazio">Escolha o período.</div>`;
  else if (!D.regs.length) corpo = `<div class="vazio">Nenhuma venda neste período.</div>`;
  else {
    const maxH = Math.max(...D.horas, 1);
    // horas na ordem do expediente (começa às 6h) e só do primeiro ao último horário com venda
    const ordem = D.horas.map((v, i) => ({ v, i })).sort((x, y) => (x.i - CORTE + 24) % 24 - (y.i - CORTE + 24) % 24);
    const com = ordem.map((x, k) => x.v > 0 ? k : -1).filter(k => k >= 0);
    const hs = com.length ? ordem.slice(com[0], com.at(-1) + 1) : [];
    const listaDias = Object.entries(D.dias).sort();
    const maxD = Math.max(...listaDias.map(x => x[1]), 1);
    corpo = `<div class="kpis">
      <div class="kpi cartao dest"><small>Faturamento</small><b class="num">${brl(D.res.total)}</b></div>
      <div class="kpi cartao"><small>Atendimentos</small><b class="num">${D.res.n}</b></div>
      <div class="kpi cartao"><small>Ticket médio</small><b class="num">${brl(D.res.total / D.res.n)}</b></div>
      <div class="kpi cartao"><small>Serviço</small><b class="num">${brl(D.res.taxa)}</b></div>
      <div class="kpi cartao"><small>Couvert</small><b class="num">${brl(D.res.couvert)}</b></div>
      <div class="kpi cartao"><small>Descontos</small><b class="num">${brl(D.res.desconto)}</b></div>
      ${D.res.md ? `<div class="kpi cartao"><small>Mais Delivery (${D.res.mdN} pedido(s))</small><b class="num">${brl(D.res.md)}</b></div>` : ""}</div>
    <div class="rel-grade">
      <section class="cartao bloco"><h3>Mais vendidos</h3><div class="tabela"><table><thead><tr><th>Produto</th><th class="r">Qtd.</th><th class="r">Valor</th></tr></thead><tbody>
        ${D.prods.slice(0, 25).map(p => `<tr><td>${esc(p.nome)}</td><td class="r num">${p.un === "kg" ? kgTxt(p.qtd) : p.qtd.toLocaleString("pt-BR")}</td><td class="r num">${brl(p.valor)}</td></tr>`).join("")}</tbody></table></div>
        ${D.prods.length > 25 ? `<p class="mini">E mais ${D.prods.length - 25} produto(s) na planilha.</p>` : ""}</section>
      <section class="cartao bloco"><h3>Vendas por garçom</h3><div class="tabela"><table><thead><tr><th>Garçom</th><th class="r">Itens</th><th class="r">Vendeu</th><th class="r">Serviço</th></tr></thead><tbody>
        ${D.garcons.map(g => `<tr><td>${esc(g.nome)}</td><td class="r num">${Math.round(g.itens)}</td><td class="r num">${brl(g.valor)}</td><td class="r num">${brl(g.servico || 0)}</td></tr>`).join("")}</tbody></table></div>
        <p class="mini">O serviço é dividido pelo que cada garçom lançou nas contas que pagaram os ${String(cfg().taxaServico || 10).replace(".", ",")}%.</p></section>
      <section class="cartao bloco"><h3>Vendas por horário</h3><div class="barras">${hs.map(x => `<div class="bar-l"><span class="num">${String(x.i).padStart(2, "0")}h</span><i style="width:${Math.round(x.v / maxH * 100)}%"></i><b class="num">${brl(x.v)}</b></div>`).join("")}</div></section>
      <section class="cartao bloco"><h3>Por categoria</h3><div class="barras">${D.cats.map(([c, v]) => `<div class="bar-l larga"><span>${esc(c)}</span><i style="width:${Math.round(v / D.cats[0][1] * 100)}%"></i><b class="num">${brl(v)}</b></div>`).join("")}</div>
        ${listaDias.length > 1 ? `<h3 style="margin-top:18px">Por dia</h3><div class="barras">${listaDias.map(([d, v]) => `<div class="bar-l larga"><span class="num">${dataBR(d).slice(0, 5)} ${["dom", "seg", "ter", "qua", "qui", "sex", "sáb"][new Date(d + "T12:00").getDay()]}</span><i style="width:${Math.round(v / maxD * 100)}%"></i><b class="num">${brl(v)}</b></div>`).join("")}</div>` : ""}</section>
    </div>`;
  }
  const K = S.rel.consumo;
  if (!R.carregando && D && K && K.n) corpo += `<section class="cartao bloco" style="margin-top:14px"><h3>Consumo dos funcionários <small style="font-weight:500;color:var(--muted)">· não entra no caixa</small></h3>
    <p class="mini">${K.n} registro(s) · valor de referência pelo preço do cardápio: <b>${brl(K.ref)}</b></p>
    <div class="rel-grade" style="margin-top:6px"><div class="tabela"><table><thead><tr><th>Funcionário</th><th class="r">Vezes</th><th class="r">Itens</th><th class="r">Referência</th></tr></thead><tbody>
      ${K.func.map(f => `<tr><td>${esc(f.nome)}</td><td class="r num">${f.vezes}</td><td class="r num">${Math.round(f.itens)}</td><td class="r num">${brl(f.ref)}</td></tr>`).join("")}</tbody></table></div>
    <div class="tabela"><table><thead><tr><th>Item</th><th class="r">Qtd.</th><th class="r">Referência</th></tr></thead><tbody>
      ${K.itens.slice(0, 20).map(i => `<tr><td>${esc(i.nome)}</td><td class="r num">${i.un === "kg" ? kgTxt(i.qtd) : i.qtd.toLocaleString("pt-BR")}</td><td class="r num">${brl(i.ref)}</td></tr>`).join("")}</tbody></table></div></div></section>`;
  return `<div class="barra-ferr rel-filtro">${atalho("Hoje", h, h)}${atalho("Ontem", somaDias(h, -1), somaDias(h, -1))}${atalho("7 dias", somaDias(h, -6), h)}${atalho("Este mês", mes, h)}${atalho("Mês passado", mesAnt, fimMesAnt)}
    <label class="campo">De <input type="date" id="relDe" class="inp" value="${R.de}"></label><label class="campo">Até <input type="date" id="relAte" class="inp" value="${R.ate}"></label>
    ${D && D.regs.length ? `<button class="btn" data-act="relPlanilha">Baixar planilha</button>` : ""}</div>${corpo}`;
}
function planilhaRelatorio() {
  const D = S.rel.dados; if (!D) return;
  const L = [csvCampo(`${cfg().nome || "Espetinho"} - Vendas de ${dataBR(S.rel.de)} a ${dataBR(S.rel.ate)}`), "", ["Produto", "Quantidade", "Valor (R$)"].map(csvCampo).join(";")];
  for (const p of D.prods) L.push([p.nome, String(p.qtd).replace(".", ","), brlCsv(p.valor)].map(csvCampo).join(";"));
  L.push("", ["Garçom", "Itens", "Vendeu (R$)", "Serviço (R$)"].map(csvCampo).join(";"));
  for (const g of D.garcons) L.push([g.nome, String(Math.round(g.itens)), brlCsv(g.valor), brlCsv(g.servico || 0)].map(csvCampo).join(";"));
  baixar(`vendas-${S.rel.de}-a-${S.rel.ate}.csv`, "﻿" + L.join("\r\n"), "text/csv;charset=utf-8");
}

/* ---------- estoque ---------- */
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
    <span class="chip"><b class="num" style="color:var(--perigo)">${baixos.filter(p => situacao(p).cls === "zero").length}</b> zerados</span>
    ${baixos.length ? `<button class="btn peq" data-act="listaCompras">Lista de compras</button>` : ""}</div>
  <p style="color:var(--muted);margin:0 0 14px;max-width:70ch">Cada pedido lançado na mesa ou na comanda já baixa o estoque na hora, sem esperar fechar a conta. Se o pedido for cancelado ou um item removido, a quantidade volta. Use <b>+ Entrada</b> quando chegar mercadoria e <b>Ajustar contagem</b> depois de contar o que sobrou.</p>
  ${ctrl.length ? `<div class="cartao tabela"><table><thead><tr><th>Produto</th><th>Em estoque</th><th>Vendido hoje<br><small style="font-weight:400">com mesas abertas</small></th><th>Mínimo</th><th>Situação</th><th></th></tr></thead><tbody>
    ${ctrl.sort((a, b) => situacao(b).cls.localeCompare(situacao(a).cls) || a.nome.localeCompare(b.nome)).map(linha).join("")}</tbody></table></div>`
    : `<div class="vazio">Nenhum produto com controle de estoque. Marque "Controlar" no Cardápio.</div>`}
  <div class="secao"><h2>Últimas entradas e ajustes</h2></div>
  ${S.movs.length ? `<div class="cartao tabela"><table><thead><tr><th>Quando</th><th>Produto</th><th>Tipo</th><th class="r">Quantidade</th><th class="r">Ficou com</th></tr></thead><tbody>
    ${S.movs.slice(0, 30).map(m => `<tr><td class="num nowrap">${new Date(m.t).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</td><td>${esc(m.nome)}</td>
    <td>${m.tipo === "ajuste" ? "Ajuste de contagem" : "Entrada"}</td><td class="r num">${m.tipo === "ajuste" ? "" : "+"}${qtdTxt(m.qtd, m.un)}</td><td class="r num">${qtdTxt(m.depois, m.un)}</td></tr>`).join("")}</tbody></table></div>`
    : `<div class="vazio">Nenhuma entrada registrada ainda.</div>`}`;
}

/* ---------- cardápio ---------- */
function viewCardapio() {
  if (!S.draft) S.draft = (cfg().produtos || []).map(p => ({ ...p }));
  const d = S.draft;
  const opSetor = (p, v, t) => `<option value="${v}" ${(p.setor || "") === v ? "selected" : ""}>${t}</option>`;
  return `<p style="color:var(--muted);margin:0 0 14px;max-width:80ch">Em <b>Preparo</b>, escolha para onde o pedido vai: <b>Cozinha</b> (porções e pratos), <b>Bar</b> (drinques) ou <b>Churrasqueira</b>. Bebidas que o garçom mesmo pega ficam em <b>Nenhum</b>. Em <b>Happy hour</b>, coloque o preço promocional (vale no horário configurado em Ajustes). Em <b>Opções</b>, escreva as variações com o preço de cada uma separadas por ponto e vírgula (ex.: <i>Carne 25; Frango 22</i>): o garçom toca no produto e escolhe.</p>
  <div class="cartao cardapio-lista"><div>
   <div class="prow gb cab"><span>Produto</span><span>Categoria</span><span>Vende por</span><span>Preço (R$)</span><span>Happy hour</span><span>Preparo</span><span>Estoque</span><span>Mínimo</span><span></span></div>
   ${d.map((p, i) => `<div class="prow gb">
     <span class="pnome"><input id="p-n-${p.id}" data-p="${i}" data-k="nome" value="${esc(p.nome)}" placeholder="Nome do produto" aria-label="Nome"><input id="p-s-${p.id}" class="sab" data-p="${i}" data-k="sabores" value="${esc(p.sabores || "")}" placeholder="Opções (opcional): Carne 25; Frango 22" aria-label="Opções e preços"></span>
     <input id="p-c-${p.id}" data-p="${i}" data-k="cat" value="${esc(p.cat)}" placeholder="Categoria" aria-label="Categoria" list="listaCats">
     <select id="p-u-${p.id}" data-p="${i}" data-k="unidade" aria-label="Vende por"><option value="un" ${p.unidade !== "kg" ? "selected" : ""}>Unidade</option><option value="kg" ${p.unidade === "kg" ? "selected" : ""}>Quilo</option></select>
     <input id="p-v-${p.id}" data-p="${i}" data-k="preco" value="${esc(moedaTxt(p.preco))}" inputmode="decimal" placeholder="0,00" aria-label="Preço">
     <input id="p-h-${p.id}" data-p="${i}" data-k="promo" value="${esc(p.promo ? moedaTxt(p.promo) : "")}" inputmode="decimal" placeholder="—" aria-label="Preço no happy hour">
     <select id="p-x-${p.id}" data-p="${i}" data-k="setor" aria-label="Preparo">${opSetor(p, "", "Nenhum")}${opSetor(p, "cozinha", "Cozinha")}${opSetor(p, "bar", "Bar")}${opSetor(p, "churrasqueira", "Churrasqueira")}${opSetor(p, DUPLO, "Cozinha e Churrasqueira")}</select>
     <label class="ck"><input type="checkbox" id="p-e-${p.id}" data-p="${i}" data-k="controla" ${p.controla ? "checked" : ""}>Controlar</label>
     <input id="p-m-${p.id}" data-p="${i}" data-k="minimo" value="${esc(String(p.minimo ?? 0).replace(".", ","))}" inputmode="decimal" aria-label="Estoque mínimo" ${p.controla ? "" : "disabled"}>
     <button class="x" data-act="rmProd" data-i="${i}" aria-label="Remover ${esc(p.nome)}">×</button></div>`).join("") || `<div class="vazio" style="margin:12px">Nenhum produto ainda.</div>`}
  </div></div>
  <datalist id="listaCats">${[...new Set(d.map(p => p.cat).filter(Boolean))].map(c => `<option value="${esc(c)}">`).join("")}</datalist>
  <div class="linha" style="margin-top:16px;max-width:560px"><button class="btn" data-act="addProd">+ Adicionar produto</button><button class="btn ouro" data-act="salvarCardapio">Salvar cardápio</button></div>
  <p style="color:var(--muted);font-size:13px">Mudanças de preço valem para os próximos pedidos. O que já foi lançado mantém o preço da hora.</p>`;
}

/* ---------- ajustes ---------- */
function viewConfig() {
  const c = cfg();
  if (!S.aj) S.aj = { nome: c.nome || "", numMesas: c.numMesas, numFichas: c.numFichas, taxaServico: String(c.taxaServico || 0).replace(".", ","), couvert: c.couvert ? moedaTxt(c.couvert) : "", couvertAuto: !!c.couvertAuto,
    inicioNoite: String(inicioNoite()), mostrarEstoque: usaEsgotado(), garcomLiberacao: usaLiberacao(), maisDelivery: usaMaisDelivery(), coresMesa: usaCoresMesa(), happyAtivo: !!c.happy.ativo, happyIni: c.happy.ini, happyFim: c.happy.fim, happyDias: [...(c.happy.dias || [])], pixChave: c.pix.chave || "", pixNome: c.pix.nome || "", pixCidade: c.pix.cidade || "" };
  const a = S.aj;
  const l = licenca(); const sup = M.suporte || {};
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
  const endereco = location.href.split("#")[0].split("?")[0];
  const DIAS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
  return `<div class="ajustes">
  <section class="cartao bloco"><h3>Espetinho</h3>
    <div class="logo-prev"><div class="circ">${S.logo ? `<img src="${S.logo}" alt="Logo atual">` : "Sem logo"}</div>
      <div class="linha"><label class="btn arquivo">${S.logo ? "Trocar logo" : "Enviar logo"}<input type="file" id="logoArq" accept="image/png,image/jpeg,image/webp"></label>
      ${S.logo ? `<button class="btn limpo" data-act="removerLogo">Remover</button>` : ""}</div></div>
    <label class="campo">Nome (aparece no cupom e no livro caixa)<input id="aj-nome" data-aj="nome" value="${esc(a.nome)}" placeholder="Ex.: Espetinho do Zé"></label>
    <div class="dupla"><label class="campo">Mesas<input id="aj-mesas" data-aj="numMesas" type="number" min="0" max="200" value="${esc(a.numMesas)}"></label>
    <label class="campo">Comandas de balcão / viagem<input id="aj-fichas" data-aj="numFichas" type="number" min="0" max="500" value="${esc(a.numFichas)}"></label></div>
    <div class="dupla"><label class="campo">Taxa de serviço (%)<input id="aj-taxa" data-aj="taxaServico" inputmode="decimal" value="${esc(a.taxaServico)}" placeholder="10"><small>Use 0 para não cobrar. Com taxa, ela vem marcada ao fechar as contas.</small></label>
    <label class="campo">Couvert artístico por pessoa (R$)<input id="aj-couvert" data-aj="couvert" inputmode="decimal" value="${esc(a.couvert)}" placeholder="0,00"><small>Use 0 se não tiver música ao vivo.</small></label></div>
    <label class="campo">Turno da noite começa às (hora)<input id="aj-noite" data-aj="inicioNoite" type="number" min="6" max="23" value="${esc(a.inicioNoite)}"><small>Ex.: 17 = contas fechadas a partir das 17h contam na noite. A noite vai até ${CORTE}h da madrugada.</small></label>
    <label class="ck-taxa"><input type="checkbox" id="aj-couvertAuto" ${a.couvertAuto ? "checked" : ""}> Cobrar couvert hoje (vem marcado ao fechar as contas)</label>
    <button class="btn ouro" data-act="salvarAjustes">Salvar</button></section>

  <section class="cartao bloco"><h3>Garçons e estoque</h3>
    <label class="ck-taxa"><input type="checkbox" id="aj-mostrarEstoque" ${a.mostrarEstoque ? "checked" : ""}> Mostrar a quantidade do estoque na tela do garçom e travar o que estiver esgotado</label>
    <p class="mini">Vale para os produtos com "Controlar" marcado no Cardápio. A quantidade muda na hora em todos os celulares.</p>
    <label class="ck-taxa"><input type="checkbox" id="aj-garcomLiberacao" ${a.garcomLiberacao ? "checked" : ""}> O garçom só usa o aplicativo depois que o caixa liberar</label>
    <p class="mini">O pedido aparece em "Celulares" no Salão do caixa. Vale até o fim do dia; ao fechar o caixa, todos os garçons são bloqueados.</p>
    <label class="ck-taxa"><input type="checkbox" id="aj-maisDelivery" ${a.maisDelivery ? "checked" : ""}> Forma de pagamento Mais Delivery (fica à parte do caixa)</label>
    <label class="ck-taxa"><input type="checkbox" id="aj-coresMesa" ${a.coresMesa ? "checked" : ""}> Mesas coloridas: verde = livre, vermelha = ocupada</label>
    <p class="mini">Aparece na hora de receber a conta. O valor fica separado no caixa, com o total da semana para conferir o pagamento de segunda.</p>
    <button class="btn ouro" data-act="salvarAjustes">Salvar</button></section>

  <section class="cartao bloco"><h3>Happy hour</h3>
    <p>No horário do happy hour, os produtos com preço de happy hour no Cardápio entram com o preço promocional.</p>
    <label class="ck-taxa"><input type="checkbox" id="aj-happyAtivo" ${a.happyAtivo ? "checked" : ""}> Happy hour ligado</label>
    <div class="dupla"><label class="campo">Começa<input type="time" id="aj-happyIni" data-aj="happyIni" value="${esc(a.happyIni)}"></label><label class="campo">Termina<input type="time" id="aj-happyFim" data-aj="happyFim" value="${esc(a.happyFim)}"></label></div>
    <div class="dias">${DIAS.map((d, i) => `<button data-act="happyDia" data-d="${i}" aria-pressed="${a.happyDias.includes(i)}">${d}</button>`).join("")}</div>
    <button class="btn ouro" data-act="salvarAjustes">Salvar</button></section>

  <section class="cartao bloco"><h3>Pix do espetinho</h3>
    <p>Com a chave Pix cadastrada, o caixa mostra um QR Code com o valor exato da conta para o cliente pagar.</p>
    <label class="campo">Chave Pix<input id="aj-pixChave" data-aj="pixChave" value="${esc(a.pixChave)}" placeholder="CPF, CNPJ, telefone, e-mail ou chave aleatória"></label>
    <div class="dupla"><label class="campo">Nome do recebedor<input id="aj-pixNome" data-aj="pixNome" value="${esc(a.pixNome)}" placeholder="Como está no banco"></label>
    <label class="campo">Cidade<input id="aj-pixCidade" data-aj="pixCidade" value="${esc(a.pixCidade)}" placeholder="Ex.: Sao Miguel do Araguaia"></label></div>
    <button class="btn ouro" data-act="salvarAjustes">Salvar</button></section>

  <section class="cartao bloco"><h3>Licença</h3>
    <p>${licTxt}</p>
    <label class="campo">Código desta conta<div class="codigo"><span id="codConta">${esc(codigo)}</span><button class="btn peq" data-act="copiar" data-alvo="codConta">Copiar</button></div></label>
    ${pixHtml}</section>

  <section class="cartao bloco"><h3>Celulares do espetinho</h3>
    <p>Em cada celular, abra o endereço abaixo (ou aponte a câmera para o QR Code), entre com o <b>mesmo e-mail e senha</b> e escolha a função. Não precisa de computador ligado.</p>
    <div class="qr-end">${window.Pix ? window.Pix.qrSvg(endereco, 170) : ""}<div><span class="endereco" id="endCel">${esc(endereco)}</span><button class="btn peq" data-act="copiar" data-alvo="endCel">Copiar</button></div></div>
    <p><b>iPhone:</b> abra no Safari, toque em Compartilhar e em "Adicionar à Tela de Início".<br><b>Android:</b> no Chrome, toque nos três pontinhos e em "Instalar app".</p>
    <p>Sem internet, o celular continua lançando e manda para a churrasqueira assim que a internet voltar.</p></section>

  <section class="cartao bloco"><h3>PIN do caixa</h3>
    <p>O PIN protege o fechamento de contas, o caixa, os relatórios, o estoque e os ajustes. Os celulares dos atendentes, da churrasqueira, da cozinha e do bar não pedem PIN.</p>
    <div class="linha"><button class="btn" data-act="novoPin">Trocar o PIN</button><button class="btn" data-act="bloquear">Bloquear o caixa agora</button></div></section>

  <section class="cartao bloco"><h3>Cópia dos dados</h3>
    <p>As vendas ficam guardadas na nuvem. Se quiser uma cópia no aparelho, baixe aqui (precisa de internet).</p>
    <div class="linha"><button class="btn" data-act="livroMes">Livro caixa do mês (Excel)</button><button class="btn" data-act="copiaDados">Baixar cópia completa</button></div>
</section>

  <section class="cartao bloco"><h3>Este aparelho</h3>
    <p>Conta: <b>${esc(S.usuario && S.usuario.email || "")}</b>${banco && banco.demo ? " (os dados ficam só neste aparelho)" : ""}<br>Nome: <b>${esc(S.nome || "-")}</b><br>${NOME_APP} versão ${VERSAO}</p>
    <div class="linha"><button class="btn" data-act="trocarPapel">Trocar função ou nome</button></div>
    <div class="linha"><button class="btn limpo" data-act="sairConta">Sair da conta</button></div>
    ${banco && banco.demo ? `<button class="btn perigo" data-act="zerarDemo">Apagar os dados da demonstração</button>` : ""}</section>
  </div>`;
}

function viewPeso(p) {
  const g = parseInt(S.peso.g || "0", 10);
  const valor = cent(precoAgora(p) * g / 1000);
  return `<div class="peso"><p class="rotulo">Peso de ${esc(p.nome)} · ${brl(precoAgora(p))} o quilo</p>
    <div class="visor"><div><small>Peso</small><span class="g num">${g.toLocaleString("pt-BR")}<i>g</i></span></div><div class="r"><small>Valor</small><b class="num">${brl(valor)}</b></div></div>
    <div class="atalhos">${[100, 250, 500, 1000].map(v => `<button data-act="pesoSet" data-g="${v}">${v >= 1000 ? v / 1000 + " kg" : v + " g"}</button>`).join("")}</div>
    <div class="teclado">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => `<button data-act="tecla" data-k="${n}">${n}</button>`).join("")}
      <button data-act="tecla" data-k="C" aria-label="Limpar">C</button><button data-act="tecla" data-k="0">0</button><button data-act="tecla" data-k="<" aria-label="Apagar">⌫</button></div>
    <div class="linha"><button class="btn" data-act="pesoCancelar">Voltar</button><button class="btn ouro" data-act="pesoOk" ${g > 0 ? "" : "disabled"}>Lançar ${g > 0 ? gTxt(g / 1000) : ""}</button></div></div>`;
}

/* ---------- painel da comanda ---------- */
function rodapeFechar(c) {
  const cl = S.closing; const k = contaDe(c, cl); const C = cfg();
  const pix = C.pix && C.pix.chave && window.Pix && cl.forma === "Pix" && k.restante > 0;
  const valorPix = Math.min(num(cl.valor) > 0 ? num(cl.valor) : k.restante, k.restante);
  return `<div class="fech-linhas">
    <div><span>Consumo</span><b class="num">${brl(k.subtotal)}</b></div>
    <div class="desc"><span>Desconto</span><span class="desc-ctl"><input id="descVal" inputmode="decimal" value="${esc(cl.desc)}" placeholder="0" aria-label="Desconto"><button data-act="descTipo" aria-pressed="${!cl.descPct}">R$</button><button data-act="descTipo" aria-pressed="${!!cl.descPct}">%</button></span><b class="num">${k.desconto ? "- " + brl(k.desconto) : ""}</b></div>
    ${k.pct > 0 ? `<label class="ck-taxa"><input type="checkbox" id="taxaCk" ${cl.taxa ? "checked" : ""}> Serviço (${String(k.pct).replace(".", ",")}%)<b class="num">${k.taxa ? "+ " + brl(k.taxa) : ""}</b></label>` : ""}
    ${+C.couvert > 0 ? `<label class="ck-taxa"><input type="checkbox" id="couvertCk" ${cl.couvert ? "checked" : ""}> Couvert (${brl(+C.couvert)} × ${k.pessoas})<b class="num">${k.couvert ? "+ " + brl(k.couvert) : ""}</b></label>` : ""}
  </div>
  <div class="total"><span>Total a pagar</span><b class="num">${brl(k.total)}</b></div>
  <div class="dividir"><span>Pessoas</span><div class="qtd"><button data-act="pesMenos" aria-label="Menos pessoas">−</button><span class="num">${k.pessoas}</span><button data-act="pesMais" aria-label="Mais pessoas">+</button></div>${k.pessoas > 1 ? `<b class="num">${brl(k.total / k.pessoas)} cada</b>` : ""}</div>
  ${cl.pags.length || k.antes ? `<div class="pagos">${parciaisDe(c).map(p => `<div><span>${esc(p.forma)} <small class="tef-tag">haver${p.nome ? " · " + esc(p.nome) : ""}</small></span><b class="num">${brl(p.valor)}</b><span></span></div>`).join("")}${cl.pags.map((p, i) => `<div><span>${esc(p.forma)}${p.haver ? ` <small class="tef-tag">${esc(p.nome || "")}</small>` : ""}</span><b class="num">${brl(p.valor)}</b><button class="x" data-act="rmPag" data-i="${i}" aria-label="Tirar">×</button></div>`).join("")}
    <div class="falta"><span>${k.restante > 0 ? "Falta receber" : k.troco > 0 ? "Troco" : "Tudo recebido"}</span><b class="num">${brl(k.restante > 0 ? k.restante : k.troco)}</b></div></div>` : ""}
  ${blocoHaverConta(c, cl, k)}
  ${k.restante > 0 ? `<div class="pag">${formasPag().map(p => `<button data-act="pag" data-p="${p}" aria-pressed="${cl.forma === p}">${p}</button>`).join("")}</div>
  ${cl.forma ? `<label class="campo">${cl.forma === "Dinheiro" ? "Valor recebido em dinheiro" : "Valor no " + cl.forma} <small>(deixe vazio para ${brl(k.restante)})</small><input id="pagValor" inputmode="decimal" value="${esc(cl.valor)}" placeholder="${moedaTxt(k.restante)}" autocomplete="off"></label>
    ${cl.forma === "Dinheiro" && num(cl.valor) > k.restante ? `<div class="troco">Troco: <b class="num" style="color:var(--ok);font-size:20px">${brl(num(cl.valor) - k.restante)}</b></div>` : ""}
    ${pix ? `<div class="pix pix-conta"><div class="pix-qr">${window.Pix.qrSvg(window.Pix.payloadPix({ chave: C.pix.chave, nome: C.pix.nome || C.nome, cidade: C.pix.cidade || "BRASIL", valor: valorPix, txid: "GB" + Date.now().toString(36).toUpperCase() }), 200)}</div><p>Mostre para o cliente pagar <b class="num">${brl(valorPix)}</b>. Confira no app do banco antes de confirmar.</p></div>` : ""}
    <button class="btn bloco" data-act="addPag">Receber ${cl.forma} e dividir com outra forma</button>` : ""}` : ""}
  <div class="linha"><button class="btn" data-act="voltar">Voltar</button><button class="btn ouro" data-act="finalizar" ${k.restante > 0 && !cl.forma ? "disabled" : ""}>Confirmar pagamento</button></div>`;
}
function painel() {
  if (!S.open) return "";
  const key = S.open; const [tipo, n] = key.split("-"); const c0 = S.abertas[key]; const its = itensDe(c0); const c = its.length ? c0 : null; const tot = totalDe(c);
  const prods = cfg().produtos || []; const cats = ["Todas", ...new Set(prods.map(p => p.cat || "Outros"))];
  const q = S.q.trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  const lista = prods.filter(p => (S.cat === "Todas" || (p.cat || "Outros") === S.cat) && (!q || p.nome.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").includes(q)));
  const st = !c ? "livre" : c.status;
  const pesoP = S.peso && prod(S.peso.pid);
  const hh = happyAgora();
  let pe;
  if (S.closing && c) pe = rodapeFechar(c);
  else if (S.transf) {
    const T = S.transf;
    pe = `<p class="rotulo" style="margin:0">Transferir para</p><div class="pag" style="grid-template-columns:1fr 1fr"><button data-act="trTipo" data-t="mesa" aria-pressed="${T.tipo === "mesa"}">Mesa</button><button data-act="trTipo" data-t="ficha" aria-pressed="${T.tipo === "ficha"}">Comanda</button></div>
    <label class="campo">Número<input id="trNum" inputmode="numeric" value="${esc(T.n)}" placeholder="Ex.: 7" autocomplete="off"></label>
    ${T.n && S.abertas[T.tipo + "-" + T.n] && itensDe(S.abertas[T.tipo + "-" + T.n]).length ? `<div class="aviso amarelo" style="margin:0"><span>${nomeTipo(T.tipo)} ${esc(T.n)} já está aberta: as duas contas vão ficar juntas.</span></div>` : ""}
    <div class="linha"><button class="btn" data-act="trCancelar">Voltar</button><button class="btn ouro" data-act="trOk" ${T.n ? "" : "disabled"}>Transferir</button></div>`;
  } else if (S.confirmCancel) {
    pe = `<div class="aviso perigo" style="margin:0"><span>Cancelar ${tipo === "mesa" ? "a mesa" : "a comanda"} ${n}? Os itens serão apagados, voltam para o estoque e nada entra no caixa.</span></div>
    <div class="linha"><button class="btn" data-act="naoCancelar">Manter</button><button class="btn perigo" data-act="simCancelar">Sim, cancelar</button></div>`;
  } else if (tipo === "func") {
    const ref = cent(its.reduce((s, i) => s + (i.ref || 0) * i.qtd, 0));
    pe = `<div class="total"><span>Sem valor · não entra no caixa</span><b class="num" style="font-size:15px">referência ${brl(ref)}</b></div>
    ${c ? `<div class="linha"><button class="btn ouro" data-act="regConsumo">Registrar consumo</button></div>${ehCaixa() ? `<div class="linha"><button class="btn limpo" data-act="cancelar">Cancelar consumo</button></div>` : ""}`
      : `<p style="color:var(--muted);margin:0;font-size:13px">Toque nos produtos que o funcionário vai consumir. Eles baixam o estoque, sem valor.</p>`}`;
  } else {
    pe = `<div class="total"><span>Total</span><b class="num">${brl(tot)}</b></div>${blocoParciais(c, tot)}
    ${c ? `<div class="linha"><button class="btn conta" data-act="conta">${c.status === "conta" ? "Desfazer pedido de conta" : "Pedir conta"}</button><button class="btn" data-act="trAbrir">Transferir / juntar</button></div>` : ""}
    ${!ehCaixa() ? (c ? `<p style="color:var(--muted);margin:0;font-size:13px">O fechamento da conta é feito no caixa.</p>` : `<p style="color:var(--muted);margin:0;font-size:13px">Toque nos produtos para abrir a comanda.</p>`)
      : c ? `<div class="linha"><button class="btn ouro" data-act="fecharConta">Fechar conta</button></div>
      ${S.parcialForm ? formParcial() : `<div class="linha"><button class="btn" data-act="parcialAbrir">Receber uma parte (haver)</button></div>`}
      <div class="linha"><button class="btn limpo" data-act="printPrevia">Imprimir prévia</button><button class="btn limpo" data-act="cancelar">Cancelar comanda</button></div>`
      : `<p style="color:var(--muted);margin:0">Toque nos produtos para abrir a comanda.</p>`}`;
  }
  const cab = tipo === "func" ? "" : S.cliForm != null ? `<span class="cli-edit"><input id="cliNome" value="${esc(S.cliForm)}" maxlength="40" placeholder="Nome do cliente"><button class="btn peq ouro" data-act="cliSalvar">OK</button></span>`
    : `<button class="cli-btn" data-act="cliEditar">${c0 && c0.cliente ? esc(c0.cliente) : "+ nome do cliente"}</button>`;
  return `<div class="veu" data-act="fechar"></div>
  <section class="painel" role="dialog" aria-label="${esc(nomeCom(tipo, n))}">
   <div class="p-topo"><h2>${esc(nomeCom(tipo, n))}</h2><span class="est ${st}">${st === "livre" ? "Livre" : st === "conta" ? "Pediu a conta" : "Aberta"}</span>
    ${c ? `<span style="color:var(--muted);font-size:13px" class="num">desde ${hora(c.abertaEm)}</span>` : ""}${cab}<button class="fechar" data-act="fechar" aria-label="Fechar">×</button></div>
   <div class="p-corpo">
    ${pesoP ? `<div class="peso-resumo"><span>${its.length} ${its.length === 1 ? "item" : "itens"} na comanda</span><span>Total atual <b class="num">${brl(tot)}</b></span></div>` : `<div><p class="rotulo">Pedido</p>${its.length ? `<div class="itens">${its.map(i => `<div class="item"><div class="nm"><b>${esc(i.nome)}</b>${[i.s, i.s2].filter(k => SETORES[k]).map(k => pendNo(i, k) > 0 ? `<span class="st-brasa">${SETORES[k].fazendo}${i.qtd > 1 && feitoNo(i, k) ? " " + pendNo(i, k) : ""}</span>` : `<span class="st-pronto">${SETORES[k].pronto}</span>`).join("")}${i.hh ? `<span class="st-happy">Happy hour</span>` : ""}
      ${S.editObs === i.id ? `<span class="obs-edit"><input id="obsEdit" value="${esc(S.obsEditVal ?? i.obs ?? "")}" maxlength="60" placeholder="Ex.: sem gelo, bem passado"><button class="btn peq ouro" data-act="obsSalvar" data-id="${i.id}">OK</button></span>`
        : i.obs ? `<button class="obs" data-act="obsEditar" data-id="${i.id}">${esc(i.obs)}</button>` : i.s ? `<button class="obs vazia" data-act="obsEditar" data-id="${i.id}">+ observação</button>` : ""}
      <small class="num">${i.un === "kg" ? brl(i.preco) + "/kg" : brl(i.preco) + " cada"} · ${hora(i.t)}${i.por ? " · " + esc(i.por) : ""}</small></div>
      ${i.un === "kg" ? `<div class="qtd"><span class="peso-tag num">${gTxt(i.qtd)}</span><button data-act="remover" data-id="${i.id}" aria-label="Remover">×</button></div>`
        : `<div class="qtd"><button data-act="menos" data-id="${i.id}" aria-label="Diminuir">−</button><span class="num">${i.qtd}</span><button data-act="mais" data-id="${i.id}" aria-label="Aumentar">+</button></div>`}
      <b class="num">${brl(totalItem(i))}</b></div>`).join("")}</div>` : `<div class="vazio">Comanda vazia. Escolha um produto abaixo.</div>`}</div>`}
    ${S.closing || S.confirmCancel || S.transf ? "" : pesoP ? viewPeso(pesoP) : S.sabor && prod(S.sabor) ? viewSabor(prod(S.sabor)) : `<div><p class="rotulo">Lançar produto</p>
     <div class="ponto"><span>Ponto do espeto e observação:</span>${["", ...PONTOS].map(pt => `<button data-act="ponto" data-p="${pt}" aria-pressed="${S.ponto === pt}">${pt || "Normal"}</button>`).join("")}
       <input id="obsNova" value="${esc(S.obs)}" maxlength="40" placeholder="Obs. (ex.: sem vinagrete, sem gelo)" autocomplete="off"></div>
     <input class="busca" id="busca" type="search" placeholder="Buscar produto…" value="${esc(S.q)}" autocomplete="off">
     <div class="abas">${cats.map(ct => `<button data-act="cat" data-c="${esc(ct)}" aria-pressed="${S.cat === ct}">${esc(ct)}</button>`).join("")}</div>
     <div class="prods">${lista.map(p => { const pr = precoAgora(p), promo = hh && +p.promo > 0; const sem = p.controla && (S.estoque[p.id] || 0) <= 0; const ve = usaEsgotado() && p.controla; return `<button class="prod${setoresDoProd(p)[0] ? " s-" + setoresDoProd(p)[0] : ""}${promo ? " promo" : ""}${sem ? (ve ? " esgotado" : " sem") : ""}" data-act="add"${sem && ve ? ` aria-disabled="true"` : ""} data-pid="${esc(p.id)}">${p.unidade === "kg" ? `<svg class="kg"><use href="#i-balanca"/></svg>` : setoresDoProd(p)[0] ? `<svg class="kg"><use href="#${SETORES[setoresDoProd(p).at(-1)].icone}"/></svg>` : ""}<b>${esc(p.nome)}</b><span class="num">${saboresDe(p).length ? "a partir de " + brl(Math.min(...saboresDe(p).map(x => x.preco))) : (promo ? `<s>${brl(+p.preco)}</s> ` : "") + brl(pr) + (p.unidade === "kg" ? "/kg" : "")}</span>${ve ? (sem ? `<em class="est-q zero">ESGOTADO</em>` : `<em class="est-q${p.minimo && (S.estoque[p.id] || 0) <= p.minimo ? " baixo" : ""}">${p.unidade === "kg" ? kgTxt(S.estoque[p.id] || 0) : "Restam " + (Math.round((S.estoque[p.id] || 0) * 100) / 100).toLocaleString("pt-BR")}</em>`) : sem ? `<small>sem estoque</small>` : ""}</button>` }).join("") || `<div class="vazio" style="grid-column:1/-1">${prods.length ? "Nenhum produto encontrado." : "Cadastre os produtos no Cardápio."}</div>`}</div></div>`}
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
function menuVisivel(b) {
  const v = b.dataset.vis || "";
  const m = modo(); const usa = setoresEmUso();
  if (v === "adm") return m === "";
  if (v === "naoadm") return m !== "";
  if (v === "atende") return m !== "setor";
  if (v.startsWith("setor:")) { const s = v.slice(6); return m === "setor" ? setorDoAparelho() === s : usa.includes(s) }
  return true;
}
function render() {
  if (!banco) return;
  if (!S.usuario) return telaCheia(telaLogin());
  if (!S.lojaPronta) return telaCheia(`<div class="login-fundo"><div class="login cartao"><svg class="login-marca" viewBox="0 0 48 48"><use href="#i-marca"/></svg><h2>${NOME_APP}</h2><p>${S.err ? esc(S.err) : "Abrindo os dados do espetinho…"}</p>${S.err ? `<button class="btn limpo bloco" data-act="sairConta">Sair da conta</button>` : ""}</div></div>`);
  if (!S.papel) return telaCheia(telaPapel());
  if (S.papel === "caixa" && !S.caixaLiberado) return telaCheia(telaPin());
  if (garcomTravado()) { S.open = null; return telaCheia(telaAguardando()) }
  document.body.classList.remove("bloqueado");
  document.getElementById("loginRoot").innerHTML = "";
  document.documentElement.dataset.modo = modo();
  const ae = document.activeElement; const aid = ae && ae.id; const sel = aid && ae.selectionStart != null ? [ae.selectionStart, ae.selectionEnd] : null;
  const st = setorDoAparelho();
  if (st) S.view = SETORES[st].view;
  else if (!ehCaixa() && !["mesas", "fichas", "func", ...setoresEmUso().map(s => SETORES[s].view)].includes(S.view)) S.view = "mesas";
  document.querySelectorAll("[data-vis]").forEach(b => b.hidden = !menuVisivel(b));
  document.querySelectorAll(".menu button").forEach(b => b.setAttribute("aria-current", b.dataset.v === S.view));
  const ab = Object.values(S.abertas).filter(c => itensDe(c).length);
  document.getElementById("bMesas").textContent = ab.filter(c => c.tipo === "mesa").length || "";
  document.getElementById("bFichas").textContent = ab.filter(c => c.tipo === "ficha").length || "";
  { const bf = document.getElementById("bFunc"); if (bf) bf.textContent = ab.filter(c => c.tipo === "func").length || "" }
  for (const [k, ST] of Object.entries(SETORES)) { const n = filaSetor(k).reduce((s, g) => s + g.qtd, 0); document.getElementById(ST.badge).textContent = n || ""; avisarSom(k, n) }
  const baixos = (cfg().produtos || []).filter(p => p.controla && situacao(p).cls !== "ok").length;
  document.getElementById("bEstoque").textContent = baixos || "";
  document.getElementById("bCaixa").textContent = S.turno && S.turno.aberto ? "" : "!";
  document.getElementById("titulo").textContent = TITULOS[S.view];
  const sub = { mesas: `${cfg().numMesas} mesas`, fichas: `${cfg().numFichas} comandas de balcão`, caixa: dataBR(S.dia), relatorios: "Vendas, atendentes e horários", estoque: "Atualizado a cada pedido", cardapio: `${(cfg().produtos || []).length} produtos`, config: "Espetinho, licença, Pix e celulares" };
  if (S.view === "func") sub.func = "Consumo sem valor, só para controle";
  document.getElementById("subtitulo").textContent = st ? "Toque em Pronto e o garçom é avisado no celular" : SETOR_DA_VIEW[S.view] ? "Pedidos para preparar" : !ehCaixa() ? "Modo atendente" + (S.nome ? " · " + S.nome : "") : sub[S.view];
  document.getElementById("quem").innerHTML = S.nome ? `<b>${esc(S.nome)}</b>${{ garcom: "Atendente", caixa: "Caixa", cozinha: "Cozinha", bar: "Bar", churrasqueira: "Churrasqueira" }[S.papel] || ""}` : "";
  document.getElementById("happyTopo").hidden = !happyAgora();
  const l = licenca(); const pill = document.getElementById("licPill");
  pill.hidden = !ehCaixa() || banco.demo;
  pill.className = "lic" + (l.ativo ? "" : " alerta"); pill.innerHTML = l.modo === "licenca" ? `<b>Licença ativa</b>até ${dataBR(l.validade)}` : l.modo === "teste" ? `<b>Período de teste</b>${l.dias} dia(s) restante(s)` : `<b>Licença vencida</b>Fale com o suporte`;
  sincronia();
  const faixaTurno = ehCaixa() && S.view !== "caixa" && S.lojaPronta && !(S.turno && S.turno.aberto) ? `<div class="aviso amarelo"><span>O caixa ainda não foi aberto hoje.</span><button class="btn peq" data-act="view" data-v="caixa">Abrir caixa</button></div>` : "";
  document.getElementById("faixa").innerHTML = (banco.demo && ehCaixa() ? `<div class="aviso amarelo"><span><b>Modo demonstração:</b> os dados ficam só neste aparelho. Para usar em vários celulares, configure o Firebase.</span></div>` : "") + faixaLicenca() + faixaTurno + faixaAvisos();
  let h = "";
  if (S.err) h += `<div class="aviso perigo"><span>${esc(S.err)}</span></div>`;
  const vSetor = SETOR_DA_VIEW[S.view];
  h += vSetor ? viewSetor(vSetor) : ({ mesas: () => viewGrade("mesa"), fichas: () => viewGrade("ficha"), caixa: viewCaixa, relatorios: viewRelatorios, estoque: viewEstoque, cardapio: viewCardapio, config: viewConfig, func: viewFunc })[S.view]();
  document.getElementById("app").innerHTML = h;
  document.getElementById("panelRoot").innerHTML = painel() + modalCelulares();
  document.body.style.overflow = S.open || S.celModal ? "hidden" : "";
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
    case "view": S.view = b.dataset.v; S.draft = null; S.aj = null; S.estForm = null; S.caixaForm = null;
      if (S.view === "caixa") ouvirDia(); if (S.view === "estoque") carregarMovs(); if (S.view === "relatorios" && !S.rel.dados) carregarRelatorio(); if (S.view === "func" && ehCaixa() && !S.rank.dados) carregarRanking();
      render(); window.scrollTo(0, 0); break;
    case "abrir": S.open = b.dataset.k; render(); break;
    case "fechar": fecharPainel(); break;
    case "add": { const p = prod(b.dataset.pid); if (p) lancar(p); break }
    case "pedirLib": pedirLiberacao(true); toast("Pedido enviado para o caixa"); render(); break;
    case "libGarcom": if (adm) liberarGarcom(b.dataset.id, true); break;
    case "bloqGarcom": if (adm) liberarGarcom(b.dataset.id, false); break;
    case "celAbrir": S.celModal = true; render(); break;
    case "celFechar": S.celModal = false; render(); break;
    case "libTodos": if (adm) { const ops = opsLiberarTodos(); if (ops.length) gravar(ops, "Garçons liberados") } break;
    case "rmGarcom": if (adm) gravar([{ op: "set", p: "dados/garcons", d: { [b.dataset.id]: DEL } }], "Tirado da lista"); break;
    case "bloqTodos": if (adm) { const ops = opsBloquearTodos(); if (ops.length) gravar(ops, "Todos os celulares dos garçons foram bloqueados") } break;
    case "mais": mudarQtd(S.open, b.dataset.id, 1); break;
    case "menos": mudarQtd(S.open, b.dataset.id, -1); break;
    case "remover": removerItem(S.open, b.dataset.id); break;
    case "cat": S.cat = b.dataset.c; render(); break;
    case "tecla": { let g = S.peso.g || ""; const k = b.dataset.k; if (k === "C") g = ""; else if (k === "<") g = g.slice(0, -1); else if (g.length < 5) g = (g + k).replace(/^0+/, ""); S.peso.g = g; render(); break }
    case "pesoSet": S.peso.g = b.dataset.g; render(); break;
    case "sabor": lancarSabor(+b.dataset.i); break;
    case "saborCancelar": S.sabor = null; render(); break;
    case "hvNovo": S.haverForm = { nome: "", valor: "", forma: "Dinheiro" }; render(); document.getElementById("hvNome")?.focus(); break;
    case "hvCancelar": S.haverForm = null; render(); break;
    case "hvSalvar": salvarHaverNovo(); break;
    case "hvDevolver": devolverHaver(b.dataset.k); break;
    case "hvUsar": { const cl = S.closing; const c = S.abertas[S.open]; if (!cl || !c) break; const kk = contaDe(c, cl); const h = listaHaver().find(x => x.k === b.dataset.k); if (!h) break;
      const usado = cl.pags.filter(p => p.haver === h.k).reduce((s2, p) => s2 + p.valor, 0); const v = cent(Math.min(h.saldo - usado, kk.restante)); if (v > 0) cl.pags.push({ forma: "Haver", valor: v, haver: h.k, nome: h.nome }); render(); break }
    case "parcialAbrir": S.parcialForm = { valor: "", forma: "Dinheiro", nome: "" }; render(); document.getElementById("parcialValor")?.focus(); break;
    case "parcialCancelar": S.parcialForm = null; render(); break;
    case "parcialForma": if (S.parcialForm) { S.parcialForm.forma = b.dataset.p; render() } break;
    case "parcialSalvar": salvarParcial(); break;
    case "parcialTirar": tirarParcial(b.dataset.id); break;
    case "pesoCancelar": S.peso = null; render(); break;
    case "pesoOk": lancarPeso(); break;
    case "conta": { const c = S.abertas[S.open]; if (c) gravar([{ op: "set", p: "abertas/" + S.open, d: { ...baseComanda(S.open), status: c.status === "conta" ? "aberta" : "conta" } }]); break }
    case "cliEditar": S.cliForm = (S.abertas[S.open] || {}).cliente || ""; render(); document.getElementById("cliNome")?.focus(); break;
    case "cliSalvar": salvarCliente(); break;
    case "trAbrir": S.transf = { tipo: S.open.split("-")[0], n: "" }; render(); document.getElementById("trNum")?.focus(); break;
    case "trTipo": S.transf.tipo = b.dataset.t; render(); break;
    case "trCancelar": S.transf = null; render(); break;
    case "trOk": { const n = parseInt(S.transf.n); const max = S.transf.tipo === "mesa" ? cfg().numMesas : cfg().numFichas; if (!(n >= 1 && n <= max)) { toast("Número inválido (1 a " + max + ")."); break } transferir(S.open, S.transf.tipo + "-" + n); break }
    case "fecharConta": if (adm) { const C = cfg(); S.closing = { pags: [], forma: "", valor: "", desc: "", descPct: false, taxa: (+C.taxaServico || 0) > 0, couvert: !!C.couvertAuto && +C.couvert > 0, pessoas: 1 }; render() } break;
    case "pesMais": S.closing.pessoas = Math.min(50, (S.closing.pessoas || 1) + 1); render(); break;
    case "pesMenos": S.closing.pessoas = Math.max(1, (S.closing.pessoas || 1) - 1); render(); break;
    case "descTipo": S.closing.descPct = b.textContent.trim() === "%"; render(); break;
    case "pag": S.closing.forma = S.closing.forma === b.dataset.p ? "" : b.dataset.p; S.closing.valor = ""; render(); document.getElementById("pagValor")?.focus(); break;
    case "addPag": addPagamento(); render(); break;
    case "rmPag": S.closing.pags.splice(+b.dataset.i, 1); render(); break;
    case "voltar": S.closing = null; render(); break;
    case "finalizar": if (adm) fecharConta(); break;
    case "cancelar": if (adm) { S.confirmCancel = true; render() } break;
    case "regConsumo": registrarConsumo(S.open); break;
    case "addFunc": if (adm) addFuncionario(); break;
    case "rmFunc": if (adm) rmFuncionario(+b.dataset.n); break;
    case "rkPeriodo": S.rank.de = b.dataset.de; S.rank.ate = b.dataset.ate; carregarRanking(); break;
    case "rkImprimir": imprimirRanking(); break;
    case "rkPlanilha": planilhaRanking(); break;
    case "naoCancelar": S.confirmCancel = false; render(); break;
    case "simCancelar": if (adm) { const key = S.open; fecharPainel(); cancelarComanda(key) } break;
    case "ponto": S.ponto = b.dataset.p; render(); break;
    case "obsEditar": S.editObs = b.dataset.id; S.obsEditVal = undefined; render(); { const el = document.getElementById("obsEdit"); if (el) { el.focus(); el.select() } } break;
    case "obsSalvar": { const v = (document.getElementById("obsEdit")?.value || "").replace(/\s+/g, " ").trim().slice(0, 60); const id = b.dataset.id; S.editObs = null; S.obsEditVal = undefined;
      gravar([{ op: "set", p: "abertas/" + S.open, d: { itens: { [id]: { obs: v } } } }]); render(); break }
    case "pronto": marcarPronto(b.dataset.k, b.dataset.id, b.dataset.s); break;
    case "prontoTudo": marcarPronto(b.dataset.k, null, b.dataset.s); toast(b.dataset.nome + ": tudo pronto"); break;
    case "okAviso": S.avisos.splice(+b.dataset.n, 1); render(); break;
    case "som": S.somLigado = !S.somLigado; guardar("me_som", S.somLigado ? "1" : "0"); if (S.somLigado) bip(); render(); break;
    case "printPrevia": { const c = S.abertas[S.open]; if (c) imprimir({ ...baseComanda(S.open), cliente: c.cliente, itens: itensDe(c), total: totalDe(c), fechadaEm: Date.now() }); break }
    case "printUlt": if (S.ultimo) imprimir(S.ultimo); break;
    case "limparUlt": S.ultimo = null; render(); break;
    case "printF": imprimir(S.fechadas[+b.dataset.i]); break;
    case "livroDia": baixar(`livro-caixa-${S.dia}${S.periodo === "todos" ? "" : "-" + S.periodo}.csv`, livroCaixa(fechadasDoPeriodo(), `${cfg().nome || "Espetinho"} - Livro caixa de ${dataBR(S.dia)}${S.periodo === "todos" ? "" : " - " + PERIODO_NOME[S.periodo]}`), "text/csv;charset=utf-8"); break;
    case "periodo": S.periodo = b.dataset.t; render(); break;
    case "printResumo": imprimirResumo(fechadasDoPeriodo()); break;
    case "livroMes": baixarLivroMes(); break;
    case "cxForm": S.caixaForm = { tipo: b.dataset.t, v: "", motivo: "" }; render(); document.getElementById("cxValor")?.focus(); break;
    case "cxCancelar": S.caixaForm = null; render(); break;
    case "cxAbrir": if (adm) abrirTurno(); break;
    case "cxFundo": if (adm) { const v = num(S.caixaForm && S.caixaForm.v); if (!(v >= 0)) { toast("Digite o valor do troco."); break } gravar([{ op: "set", p: "dados/turno", d: { fundo: cent(v) } }], "Troco inicial corrigido para " + brl(v)); S.caixaForm = null; render() } break;
    case "cxMov": if (adm) movCaixa(S.caixaForm.tipo); break;
    case "cxPreFechar": if (adm) prepararFechamento(); break;
    case "cxFechar": if (adm) fecharTurno(); break;
    case "relPeriodo": S.rel.de = b.dataset.de; S.rel.ate = b.dataset.ate; carregarRelatorio(); break;
    case "relPlanilha": planilhaRelatorio(); break;
    case "listaCompras": listaCompras(); break;
    case "estAbrir": S.estForm = { pid: b.dataset.pid, tipo: b.dataset.t, v: "" }; render(); document.getElementById("estQtd")?.focus(); break;
    case "estCancelar": S.estForm = null; render(); break;
    case "estSalvar": salvarEstoque(); break;
    case "addProd": S.draft.push({ id: uid(), nome: "", preco: "", unidade: "un", cat: S.draft.at(-1)?.cat || "", setor: S.draft.at(-1)?.setor || "", controla: false, minimo: 0 }); render(); document.getElementById("p-n-" + S.draft.at(-1).id)?.focus(); break;
    case "rmProd": S.draft.splice(+b.dataset.i, 1); render(); break;
    case "salvarCardapio": salvarCardapio(); break;
    case "salvarAjustes": salvarAjustes(); break;
    case "happyDia": { const d = +b.dataset.d; const L = S.aj.happyDias; const i = L.indexOf(d); if (i >= 0) L.splice(i, 1); else L.push(d); render(); break }
    case "removerLogo": gravar([{ op: "delete", p: "dados/logo" }], "Logo removido"); break;
    case "copiaDados": baixarCopia(); break;
    case "copiar": { const el = document.getElementById(b.dataset.alvo); const t = el ? el.textContent : ""; try { await navigator.clipboard.writeText(t); toast("Copiado") } catch (er) { const r = document.createRange(); r.selectNodeContents(el); getSelection().removeAllRanges(); getSelection().addRange(r); toast("Selecionado. Use copiar.") } break }
    // entrada
    case "lgModo": Object.assign(S.login, { modo: b.dataset.m, erro: "", ok: "" }); render(); break;
    case "sairConta": guardar("me_papel", null); guardar("me_caixa_ate", null); S.papel = ""; S.caixaLiberado = false; pararOuvir(); criarLoja.feito = false; S.loja = null; S.lojaPronta = false; await banco.sair(); render(); break;
    case "papel": {
      const nome = (document.getElementById("nomeAparelho")?.value || S.nome).replace(/\s+/g, " ").trim().slice(0, 24);
      if (!nome && (b.dataset.p === "garcom" || b.dataset.p === "caixa")) { toast("Digite seu nome primeiro."); document.getElementById("nomeAparelho")?.focus(); break }
      S.nome = nome; guardar("me_nome", nome);
      S.papel = b.dataset.p; guardar("me_papel", S.papel); S.caixaLiberado = S.papel === "caixa" && caixaJaLiberado();
      S.view = SETORES[S.papel] ? SETORES[S.papel].view : "mesas"; S.open = null; render(); break
    }
    case "trocarPapel": S.papel = ""; guardar("me_papel", null); S.caixaLiberado = false; guardar("me_caixa_ate", null); S.open = null; render(); break;
    case "pinTecla": { const P = S.pin; const k = b.dataset.k; const campo = P.etapa === 1 ? "v" : "v2"; let v = P[campo]; if (k === "C") v = ""; else if (k === "<") v = v.slice(0, -1); else if (v.length < 6) v += k; P[campo] = v; P.erro = ""; render(); break }
    case "pinOk": confirmarPin(); break;
    case "novoPin": if (adm) { gravar([{ op: "set", p: "", d: { pin: DEL } }]); S.caixaLiberado = false; guardar("me_caixa_ate", null); S.pin = { v: "", v2: "", etapa: 1, erro: "" }; toast("Crie o PIN novo") } break;
    case "bloquear": bloquearCaixa(); break;
    case "zerarDemo": if (confirm("Apagar todos os pedidos, vendas e cadastros da demonstração?")) { banco.apagarTudo(); criarLoja.feito = false; location.reload() } break;
  }
});
function salvarCliente() {
  const v = (document.getElementById("cliNome")?.value || "").replace(/\s+/g, " ").trim().slice(0, 40);
  S.cliForm = null;
  const c = S.abertas[S.open];
  if (c && itensDe(c).length) gravar([{ op: "set", p: "abertas/" + S.open, d: { cliente: v } }]);
  else if (v) gravar([{ op: "set", p: "abertas/" + S.open, d: { ...baseComanda(S.open), cliente: v, status: "aberta", abertaEm: Date.now() } }]);
  else if (c) gravar([{ op: "delete", p: "abertas/" + S.open }]);
  render();
}
async function carregarMovs() { try { S.movs = (await banco.lerColecao("movimentos", null)).sort((a, b) => b.t - a.t).slice(0, 200); render() } catch (e) { } }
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
    L.erro = /auth\/(confirmar|nao-confirmado)/.test(c) ? e.message
      : /invalid-credential|wrong-password|user-not-found|invalid-login/.test(c) ? "E-mail ou senha incorretos."
      : /email-already-in-use/.test(c) ? "Este e-mail já tem conta. Use Entrar."
      : /network/.test(c) ? "Sem internet. Para entrar pela primeira vez neste celular precisa de internet."
      : /too-many-requests/.test(c) ? "Muitas tentativas. Espere alguns minutos."
      : /weak-password/.test(c) ? "Senha fraca. Use pelo menos 6 caracteres."
      : "Não foi possível: " + (e.message || c);
  }
  L.ocupado = false; render();
}
function listaCompras() {
  const ps = (cfg().produtos || []).filter(p => p.controla && situacao(p).cls !== "ok");
  const txt = `Lista de compras - ${cfg().nome || ""} - ${dataBR(hoje())}\n\n` + ps.map(p => `- ${p.nome}: tem ${qtdTxt(S.estoque[p.id] || 0, p.unidade)} (mínimo ${qtdTxt(p.minimo || 0, p.unidade)})`).join("\n");
  baixar(`lista-de-compras-${hoje()}.txt`, txt, "text/plain;charset=utf-8");
}
function salvarEstoque() {
  const f = S.estForm; if (!f || f.v === "") { toast("Digite a quantidade."); return }
  const p = prod(f.pid); const q = num(f.v);
  if (!p || !isFinite(q) || q < 0) { toast("Quantidade inválida"); return }
  const antes = S.estoque[p.id] || 0; const depois = arred(f.tipo === "ajuste" ? q : antes + q);
  gravar([{ op: "set", p: "dados/estoque", d: { [p.id]: f.tipo === "ajuste" ? q : INC(q) } },
    { op: "set", p: "movimentos/" + uid(), d: { t: Date.now(), dia: hoje(), pid: p.id, nome: p.nome, un: p.unidade, tipo: f.tipo === "ajuste" ? "ajuste" : "entrada", qtd: q, antes, depois, por: S.nome || "" } }],
    f.tipo === "ajuste" ? "Contagem ajustada" : "Entrada registrada");
  S.estForm = null; setTimeout(carregarMovs, 300); render();
}
function salvarCardapio() {
  const produtos = S.draft.filter(p => p && String(p.nome || "").trim()).map(p => ({
    id: String(p.id || uid()), nome: String(p.nome).trim().slice(0, 80), preco: Math.max(0, num(p.preco) || 0), promo: Math.max(0, num(p.promo) || 0),
    unidade: p.unidade === "kg" ? "kg" : "un", cat: String(p.cat || "Outros").trim().slice(0, 40) || "Outros",
    controla: !!p.controla, setor: SETORES[p.setor] || p.setor === DUPLO ? p.setor : "", sabores: String(p.sabores || "").trim().slice(0, 500), minimo: Math.max(0, num(p.minimo) || 0),
  }));
  gravar([{ op: "set", p: "", d: { config: { produtos } } }], "Cardápio salvo"); S.draft = null; render();
}
function salvarAjustes() {
  const a = S.aj;
  gravar([{ op: "set", p: "", d: { config: {
    nome: String(a.nome || "").slice(0, 80),
    numMesas: Math.min(200, Math.max(0, parseInt(a.numMesas) || 0)), numFichas: Math.min(500, Math.max(0, parseInt(a.numFichas) || 0)),
    taxaServico: Math.min(30, Math.max(0, num(a.taxaServico) || 0)), inicioNoite: Math.min(23, Math.max(6, parseInt(a.inicioNoite) || 17)), couvert: Math.max(0, num(a.couvert) || 0), couvertAuto: !!a.couvertAuto,
    mostrarEstoque: !!a.mostrarEstoque, garcomLiberacao: !!a.garcomLiberacao, maisDelivery: !!a.maisDelivery, coresMesa: !!a.coresMesa,
    happy: { ativo: !!a.happyAtivo, ini: a.happyIni || "17:00", fim: a.happyFim || "20:00", dias: a.happyDias.slice().sort() },
    pix: { chave: String(a.pixChave || "").trim(), nome: String(a.pixNome || "").trim(), cidade: String(a.pixCidade || "").trim() },
  } } }], "Ajustes salvos");
  S.aj = null; render();
}
document.addEventListener("input", e => {
  const t = e.target;
  if (t.id === "lgEmail") { S.login.email = t.value; return }
  if (t.id === "lgSenha") { S.login.senha = t.value; return }
  if (t.id === "lgSenha2") { S.login.senha2 = t.value; return }
  if (t.id === "busca") { S.q = t.value; render() }
  else if (t.id === "pagValor") { S.closing.valor = t.value; render() }
  else if (t.id === "descVal") { S.closing.desc = t.value; render() }
  else if (t.id === "taxaCk") { S.closing.taxa = t.checked; render() }
  else if (t.id === "couvertCk") { S.closing.couvert = t.checked; render() }
  else if (t.id === "trNum") { S.transf.n = t.value.replace(/\D/g, ""); render() }
  else if (t.id === "cxValor") { S.caixaForm.v = t.value; if (S.caixaForm.tipo === "fechar") render() }
  else if (t.id === "cxMotivo") { S.caixaForm.motivo = t.value }
  else if (t.id === "relDe" || t.id === "relAte") { }
  else if (t.id === "obsNova") { S.obs = t.value }
  else if (t.id === "obsEdit") { S.obsEditVal = t.value }
  else if (t.id === "cliNome") { S.cliForm = t.value }
  else if (t.id === "funcNome") { S.funcForm = t.value }
  else if (t.id === "parcialValor" && S.parcialForm) { S.parcialForm.valor = t.value }
  else if (t.id === "parcialNome" && S.parcialForm) { S.parcialForm.nome = t.value }
  else if (t.id === "hvNome" && S.haverForm) { S.haverForm.nome = t.value }
  else if (t.id === "hvValor" && S.haverForm) { S.haverForm.valor = t.value }
  else if (t.id === "hvTroco" && S.closing) { S.closing.trocoHaver = t.checked; render() }
  else if (t.id === "hvTrocoNome" && S.closing) { S.closing.hvNome = t.value }
  else if (t.id === "estQtd") { S.estForm.v = t.value }
  else if (t.id === "aj-couvertAuto" && S.aj) { S.aj.couvertAuto = t.checked }
  else if (t.id === "aj-happyAtivo" && S.aj) { S.aj.happyAtivo = t.checked }
  else if (t.id === "aj-mostrarEstoque" && S.aj) { S.aj.mostrarEstoque = t.checked }
  else if (t.id === "aj-garcomLiberacao" && S.aj) { S.aj.garcomLiberacao = t.checked }
  else if (t.id === "aj-maisDelivery" && S.aj) { S.aj.maisDelivery = t.checked }
  else if (t.id === "aj-coresMesa" && S.aj) { S.aj.coresMesa = t.checked }
  else if (t.dataset.aj && S.aj) S.aj[t.dataset.aj] = t.value;
  else if (t.dataset.p != null && S.draft) {
    const p = S.draft[+t.dataset.p]; const k = t.dataset.k;
    p[k] = t.type === "checkbox" ? t.checked : t.value;
    if (k === "controla" || k === "unidade") render();
  }
});
document.addEventListener("change", e => {
  const t = e.target;
  if (t.id === "logoArq") { enviarLogo(t.files[0]); t.value = ""; return }
  if (t.id === "dia" && t.value) { S.dia = t.value; ouvirDia(); render() }
  if ((t.id === "rkDe" || t.id === "rkAte") && t.value) { S.rank[t.id === "rkDe" ? "de" : "ate"] = t.value; if (S.rank.de > S.rank.ate) S.rank.ate = S.rank.de; carregarRanking() }
  if (t.id === "rkBonus" && ehCaixa()) { const v = Math.min(100, Math.max(0, num(t.value) || 0)); gravar([{ op: "set", p: "", d: { config: { bonusPct: v } } }], v ? "Bônus de " + String(v).replace(".", ",") + "% salvo" : "Bônus desligado") }
  if ((t.id === "relDe" || t.id === "relAte") && t.value) { S.rel[t.id === "relDe" ? "de" : "ate"] = t.value; if (S.rel.de > S.rel.ate) S.rel.ate = S.rel.de; carregarRelatorio() }
  if (t.id === "hvForma" && S.haverForm) S.haverForm.forma = t.value;
  if (t.id === "hvCliConta" && S.closing) { S.closing.hvCli = t.value; render() }
  if (t.dataset.p != null && S.draft && t.tagName === "SELECT") S.draft[+t.dataset.p][t.dataset.k] = t.value;
});
document.addEventListener("submit", e => { if (e.target.id === "formLogin") { e.preventDefault(); enviarLogin() } });
document.addEventListener("keydown", e => {
  const campo = e.target && e.target.matches && e.target.matches("input,textarea");
  if (S.papel === "caixa" && !S.caixaLiberado && S.usuario && S.lojaPronta && !campo) {
    if (/^[0-9]$/.test(e.key)) { const P = S.pin, k = P.etapa === 1 ? "v" : "v2"; if (P[k].length < 6) P[k] += e.key; render(); return }
    if (e.key === "Backspace") { const P = S.pin, k = P.etapa === 1 ? "v" : "v2"; P[k] = P[k].slice(0, -1); render(); return }
    if (e.key === "Enter") { confirmarPin(); return }
  }
  if (S.peso && S.open && !campo) {
    if (/^[0-9]$/.test(e.key)) { if ((S.peso.g || "").length < 5) S.peso.g = ((S.peso.g || "") + e.key).replace(/^0+/, ""); render(); e.preventDefault(); return }
    if (e.key === "Backspace") { S.peso.g = (S.peso.g || "").slice(0, -1); render(); e.preventDefault(); return }
    if (e.key === "Enter") { lancarPeso(); e.preventDefault(); return }
  }
  if (e.key === "Enter") {
    const id = e.target.id;
    if (id === "obsEdit") document.querySelector('[data-act="obsSalvar"]')?.click();
    if (id === "estQtd") salvarEstoque();
    if (id === "cliNome") salvarCliente();
    if (id === "funcNome") addFuncionario();
    if (id === "trNum") document.querySelector('[data-act="trOk"]')?.click();
    if (id === "cxValor") document.querySelector('[data-act="cxAbrir"],[data-act="cxMov"],[data-act="cxFechar"]')?.click();
    if (id === "pagValor") document.querySelector('[data-act="finalizar"]')?.click();
  }
  if (e.key === "Escape") { if (S.editObs) { S.editObs = null; render() } else if (S.peso) { S.peso = null; render() } else if (S.open) fecharPainel() }
});
window.addEventListener("online", () => { S.online = true; render() });
window.addEventListener("offline", () => { S.online = false; render() });
document.addEventListener("pointerdown", () => { try { somCtx = somCtx || new (window.AudioContext || window.webkitAudioContext)(); somCtx.resume() } catch (e) { } }, { once: true });

function relogio() {
  const d = new Date();
  document.getElementById("relogio").innerHTML = `<b>${d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}</b>${d.toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long" })}`;
}
let diaAtual = hoje();
setInterval(() => {
  relogio();
  if (hoje() !== diaAtual && S.usuario && S.lojaPronta) { diaAtual = hoje(); S.dia = diaAtual; ouvirLoja() } // virou o dia (6h da manhã)
  if (!document.activeElement || document.activeElement === document.body) render();
}, 30000);

/* ---------- instalar como aplicativo ---------- */
let pedidoInstalar = null;
window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); pedidoInstalar = e; document.getElementById("instalar").hidden = false });
document.getElementById("instalar").addEventListener("click", async () => { if (!pedidoInstalar) return; pedidoInstalar.prompt(); await pedidoInstalar.userChoice; pedidoInstalar = null; document.getElementById("instalar").hidden = true });
if ("serviceWorker" in navigator && window.isSecureContext) navigator.serviceWorker.register("./sw.js").catch(() => { });

/* ---------- sem zoom (iPhone ignora o bloqueio do navegador; aqui trava o gesto de pinça e o toque duplo) ---------- */
document.addEventListener("gesturestart", e => e.preventDefault(), { passive: false });
document.addEventListener("touchmove", e => { if (e.touches && e.touches.length > 1) e.preventDefault() }, { passive: false });
{ let ultimoToque = 0; document.addEventListener("touchend", e => { const agora = Date.now(); if (agora - ultimoToque < 320 && !(e.target.closest && e.target.closest("input,textarea,select"))) { e.preventDefault(); e.target.click && e.target.closest("button,[data-act]") && e.target.closest("button,[data-act]").click() } ultimoToque = agora }, { passive: false }) }
/* ---------- começar ---------- */
relogio();
(async () => {
  try { banco = await abrirBanco() }
  catch (e) { document.getElementById("loginRoot").innerHTML = `<div class="login-fundo"><div class="login cartao"><h2>${NOME_APP}</h2><p>Não foi possível abrir. Na primeira vez em cada celular é preciso ter internet.</p><button class="btn ouro bloco" onclick="location.reload()">Tentar de novo</button></div></div>`; document.body.classList.add("bloqueado"); return }
  S.caixaLiberado = S.papel === "caixa" && caixaJaLiberado();
  banco.aoMudarUsuario(u => {
    S.usuario = u;
    if (u) ouvirLoja(); else { pararOuvir(); S.loja = null; S.lojaPronta = false }
    render();
  });
  render();
})();
