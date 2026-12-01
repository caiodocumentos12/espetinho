// =====================================================================
//  MESTRE ESPETINHO - configuração (o Caio preenche uma vez)
// =====================================================================
//  1) firebase: cole aqui os dados do seu projeto no Firebase
//     (Console do Firebase > Configurações do projeto > Seus apps > Web).
//     Enquanto ficar null, o aplicativo abre em MODO DEMONSTRAÇÃO:
//     funciona só neste aparelho, bom para testar e mostrar ao cliente.
//  2) admin: o seu e-mail. Só ele abre o painel admin.html e renova licenças.
//  3) suporte: dados do Pix da mensalidade e do WhatsApp.
// =====================================================================
window.MESTRE = {
  firebase: {
    apiKey: "AIzaSyDJ2RSGuGGQKvX37xhdAFMVGqVIX5nlLoU",
    authDomain: "mestre-espeteiro.firebaseapp.com",
    projectId: "mestre-espeteiro",
    storageBucket: "mestre-espeteiro.firebasestorage.app",
    messagingSenderId: "880543810274",
    appId: "1:880543810274:web:3e020f11570d5cec83d4bb"
  },
  /* exemplo de como fica preenchido:
  firebase: {
    apiKey: "AIza...",
    authDomain: "mestre-espetinho.firebaseapp.com",
    projectId: "mestre-espetinho",
    storageBucket: "mestre-espetinho.appspot.com",
    messagingSenderId: "123456789",
    appId: "1:123456789:web:abc123"
  },
  */
  admin: "caiodocumentos12@gmail.com",
  diasTeste: 7,
  suporte: {
    nome: "Mestre Espetinho",
    chavePix: "60343315000163",
    cidade: "Sao Miguel do Araguaia",
    valor: 300,
    whatsapp: "(63) 99120-3732"
  }
};
