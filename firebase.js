import { initializeApp } from 'https://www.gstatic.com/firebasejs/12.0.0/firebase-app.js';
import { getAuth, setPersistence, browserSessionPersistence, onAuthStateChanged, signInWithEmailAndPassword, signOut } from 'https://www.gstatic.com/firebasejs/12.0.0/firebase-auth.js';
import { getDatabase, ref, get, onValue, update } from 'https://www.gstatic.com/firebasejs/12.0.0/firebase-database.js';

// Pasta do banco usada por este aplicativo (não mexe nos outros apps do projeto).
const BASE = 'espacoCaicaraPalavras2026';
// E-mail da conta de administrador criada no Firebase Authentication.
const ADMIN_EMAIL = 'admin-reservas@example.test';
// Código (UID) dessa conta no Firebase Authentication.
const ADMIN_UID = '0xfBqCHaMaZh5jbigGIeBuUELGa2';

const firebaseConfig = {
  apiKey: 'AIzaSyCFGrtScK87GMvAIx5mgbOG24LgupaMBiM',
  authDomain: 'espaco-caicara.firebaseapp.com',
  databaseURL: 'https://espaco-caicara-default-rtdb.firebaseio.com',
  projectId: 'espaco-caicara',
  storageBucket: 'espaco-caicara.firebasestorage.app',
  messagingSenderId: '940784430039',
  appId: '1:940784430039:web:c934f6ca1cbdd1d1ca3992'
};

export function connect(refresh, access, unavailable) {
  const app = initializeApp(firebaseConfig);
  const auth = getAuth(app);
  const db = getDatabase(app);
  // Fica logado enquanto a aba estiver aberta; ao fechar, sai sozinho.
  const persistence = setPersistence(auth, browserSessionPersistence);

  let connected = false, loaded = false, readError = '';
  const adminUid = ADMIN_UID;
  let tickets = new Map();

  const isAdmin = () => connected && !!auth.currentUser && !!adminUid && auth.currentUser.uid === adminUid;

  const show = () => {
    access(isAdmin());
    if (readError) unavailable(readError);
    else if (connected && loaded) refresh(tickets);
    else unavailable('Conectando para atualizar as palavras…');
  };

  onValue(ref(db, '.info/connected'), snap => { connected = snap.val() === true; show(); });


  onValue(ref(db, BASE + '/publico'),
    snap => {
      tickets = new Map(Object.entries(snap.val() || {}).map(([k, v]) => [Number(k), v]));
      loaded = true; readError = ''; show();
    },
    () => { readError = 'Sem permissão para ler as palavras. Confira as regras do Realtime Database no Firebase.'; show(); });

  onAuthStateChanged(auth, show);

  function requireAdmin() {
    if (!isAdmin()) throw Error('Administração não habilitada ou sem conexão.');
  }

  return {
    async login(password) {
      await persistence;
      try {
        await signInWithEmailAndPassword(auth, ADMIN_EMAIL, password);
      } catch (e) {
        throw Error('Senha inválida ou conta de administrador não criada no Firebase.');
      }
      if (auth.currentUser.uid !== adminUid) {
        await signOut(auth);
        throw Error('Esta conta não é a de administrador.');
      }
    },

    logout: () => signOut(auth),

    async contact(number) {
      requireAdmin();
      return (await get(ref(db, BASE + '/privado/' + number))).val();
    },

    async change({ number, action, name, phone, note, expectedRevision }) {
      requireAdmin();
      if (!Number.isInteger(number) || number < 1 || number > 100 || !['save', 'cancel'].includes(action)) {
        throw Error('Operação inválida.');
      }
      const revision = (expectedRevision ?? 0) + 1;
      const patch = {};
      if (action === 'save') {
        name = String(name || '').trim();
        phone = String(phone || '').replace(/\D/g, '');
        note = String(note || '').trim();
        if (name.length < 2 || name.length > 80) throw Error('O nome precisa ter entre 2 e 80 caracteres.');
        if (phone && !/^\d{10,13}$/.test(phone)) throw Error('WhatsApp inválido: use DDD + número, ex.: 13 99999-9999.');
        if (note.length > 500) throw Error('A observação passa de 500 caracteres.');
        patch['publico/' + number] = { name, status: 'indisponivel' };
        patch['privado/' + number] = { phone, note, revision };
      } else {
        patch['publico/' + number] = null;
        patch['privado/' + number] = { revision };
      }
      try {
        await update(ref(db, BASE), patch);
      } catch (e) {
        throw Error('Não foi possível salvar. Se outra edição aconteceu ao mesmo tempo, feche e abra a palavra de novo; senão, confira as regras do Firebase.');
      }
    }
  };
}
