// =====================================================================
//  MESTRE ESPETINHO - onde os dados ficam guardados
//  - Firebase (nuvem): todos os celulares do espetinho veem a mesma coisa.
//    Sem internet, o celular continua funcionando e envia quando ela voltar.
//  - Modo demonstração: guarda só neste aparelho (para testar e mostrar).
//
//  As telas pedem mudanças como uma lista de operações:
//    { op: "set", p: "abertas/mesa-4", d: {...} }   (sempre mescla)
//    { op: "delete", p: "abertas/mesa-4" }
//  Valores especiais: INC(n) soma n; DEL apaga o campo.
//  Caminhos: "" = dados da loja; "dados/estoque"; "abertas/..."; "fechadas/..."
// =====================================================================
export const INC = n => ({ __inc: n });
export const DEL = { __del: true };

const VERSAO_FB = "10.12.2";

export async function abrirBanco() {
  const cfg = window.MESTRE && window.MESTRE.firebase;
  if (cfg && cfg.apiKey) return bancoFirebase(cfg);
  return bancoDemonstracao();
}

// ---------------------------------------------------------------------
//  Firebase
// ---------------------------------------------------------------------
async function bancoFirebase(cfg) {
  const base = `https://www.gstatic.com/firebasejs/${VERSAO_FB}/`;
  const [{ initializeApp }, A, F] = await Promise.all([
    import(base + "firebase-app.js"), import(base + "firebase-auth.js"), import(base + "firebase-firestore.js")]);
  const app = initializeApp(cfg);
  const auth = A.getAuth(app);
  let db;
  try { db = F.initializeFirestore(app, { localCache: F.persistentLocalCache({ tabManager: F.persistentMultipleTabManager() }) }); }
  catch (e) { db = F.getFirestore(app); }
  let uid = null;

  const ref = p => {
    if (!uid) throw new Error("Entre na conta do espetinho primeiro.");
    return p ? F.doc(db, "lojas", uid, ...p.split("/")) : F.doc(db, "lojas", uid);
  };
  const converter = v => {
    if (v && typeof v === "object" && !Array.isArray(v)) {
      if ("__inc" in v) return F.increment(v.__inc);
      if (v.__del) return F.deleteField();
      const o = {}; for (const [k, x] of Object.entries(v)) o[k] = converter(x); return o;
    }
    return v;
  };

  return {
    demo: false,
    get uid() { return uid; },
    aoMudarUsuario(cb) { return A.onAuthStateChanged(auth, u => { uid = u ? u.uid : null; cb(u ? { uid: u.uid, email: u.email, verificado: u.emailVerified } : null); }); },
    entrar: (email, senha) => A.signInWithEmailAndPassword(auth, email, senha),
    criarConta: (email, senha) => A.createUserWithEmailAndPassword(auth, email, senha),
    redefinirSenha: email => A.sendPasswordResetEmail(auth, email),
    verificarEmail: () => auth.currentUser && A.sendEmailVerification(auth.currentUser),
    sair: () => A.signOut(auth),
    // grava no aparelho na hora; a promessa só termina quando a nuvem confirma
    aplicar(ops) {
      const b = F.writeBatch(db);
      for (const o of ops) {
        if (o.op === "delete") b.delete(ref(o.p));
        else b.set(ref(o.p), converter(o.d), { merge: true });
      }
      return b.commit();
    },
    ouvirDoc(p, cb) {
      return F.onSnapshot(ref(p), { includeMetadataChanges: true }, s => cb(s.exists() ? s.data() : null, { doCache: s.metadata.fromCache, pendente: s.metadata.hasPendingWrites }), e => cb(null, { erro: e }));
    },
    ouvirColecao(p, filtro, cb) {
      let q = F.collection(db, "lojas", uid, ...p.split("/"));
      if (filtro) q = F.query(q, ...filtro.map(([c, op, v]) => F.where(c, op, v)));
      return F.onSnapshot(q, { includeMetadataChanges: true }, s => cb(s.docs.map(d => ({ id: d.id, ...d.data() })), { doCache: s.metadata.fromCache, pendente: s.metadata.hasPendingWrites }), e => cb([], { erro: e }));
    },
    async lerColecao(p, filtro) {
      let q = F.collection(db, "lojas", uid, ...p.split("/"));
      if (filtro) q = F.query(q, ...filtro.map(([c, op, v]) => F.where(c, op, v)));
      const s = await F.getDocs(q); return s.docs.map(d => ({ id: d.id, ...d.data() }));
    },
    // painel do Caio
    async listarLojas() { const s = await F.getDocs(F.collection(db, "lojas")); return s.docs.map(d => ({ id: d.id, ...d.data() })); },
    renovar: (id, fim, preco, extra = {}) => F.setDoc(F.doc(db, "lojas", id), { licenca: { fim, plano: extra.plano || "mensal", preco: preco || 0, renovadaEm: Date.now(), ...(extra.inicio ? { inicio: extra.inicio } : {}) } }, { merge: true }),
  };
}

// ---------------------------------------------------------------------
//  Modo demonstração (fica só neste aparelho)
// ---------------------------------------------------------------------
function bancoDemonstracao() {
  const CHAVE = "mestre_espetinho_demo";
  let dados = {};
  try { dados = JSON.parse(localStorage.getItem(CHAVE) || "{}"); } catch (e) { }
  const canal = "BroadcastChannel" in window ? new BroadcastChannel(CHAVE) : null;
  const ouvintes = new Set();
  const avisar = () => { for (const f of ouvintes) f(); };
  if (canal) canal.onmessage = () => { try { dados = JSON.parse(localStorage.getItem(CHAVE) || "{}"); } catch (e) { } avisar(); };
  const salvar = () => { try { localStorage.setItem(CHAVE, JSON.stringify(dados)); } catch (e) { } if (canal) canal.postMessage(1); avisar(); };
  const copia = v => v == null ? null : JSON.parse(JSON.stringify(v));

  function mesclar(alvo, novo) {
    for (const [k, v] of Object.entries(novo)) {
      if (v && typeof v === "object" && !Array.isArray(v)) {
        if ("__inc" in v) { alvo[k] = (+alvo[k] || 0) + v.__inc; continue; }
        if (v.__del) { delete alvo[k]; continue; }
        if (!alvo[k] || typeof alvo[k] !== "object" || Array.isArray(alvo[k])) alvo[k] = {};
        mesclar(alvo[k], v);
      } else alvo[k] = copia(v);
    }
  }
  const casa = (doc, filtro) => !filtro || filtro.every(([c, op, v]) => op === "==" ? doc[c] === v : op === ">=" ? doc[c] >= v : op === "<=" ? doc[c] <= v : true);
  const daColecao = (p, filtro) => Object.entries(dados).filter(([k]) => k.startsWith(p + "/") && !k.slice(p.length + 1).includes("/"))
    .map(([k, v]) => ({ id: k.slice(p.length + 1), ...copia(v) })).filter(d => casa(d, filtro));

  const usuario = { uid: "demonstracao", email: "modo demonstração", verificado: true };
  let aviso = () => { };
  let logado = localStorage.getItem(CHAVE + "_saiu") !== "1";
  return {
    demo: true,
    uid: usuario.uid,
    aoMudarUsuario(cb) { aviso = cb; setTimeout(() => cb(logado ? usuario : null), 0); return () => { }; },
    entrar: async () => { logado = true; localStorage.removeItem(CHAVE + "_saiu"); aviso(usuario); },
    criarConta: async () => { logado = true; localStorage.removeItem(CHAVE + "_saiu"); aviso(usuario); },
    redefinirSenha: async () => { }, verificarEmail: async () => { },
    sair: async () => { logado = false; localStorage.setItem(CHAVE + "_saiu", "1"); aviso(null); },
    async aplicar(ops) {
      for (const o of ops) {
        if (o.op === "delete") delete dados[o.p];
        else { if (!dados[o.p]) dados[o.p] = {}; mesclar(dados[o.p], o.d); }
      }
      salvar();
    },
    ouvirDoc(p, cb) { const f = () => cb(copia(dados[p]) || null, { doCache: false }); ouvintes.add(f); setTimeout(f, 0); return () => ouvintes.delete(f); },
    ouvirColecao(p, filtro, cb) { const f = () => cb(daColecao(p, filtro), { doCache: false }); ouvintes.add(f); setTimeout(f, 0); return () => ouvintes.delete(f); },
    async lerColecao(p, filtro) { return daColecao(p, filtro); },
    apagarTudo() { dados = {}; salvar(); },
  };
}
