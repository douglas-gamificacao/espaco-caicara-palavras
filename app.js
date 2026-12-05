const byId = id => document.getElementById(id);
const grid = byId('numbers');
const adminButton = byId('admin');

const login = byId('login');
const ticket = byId('ticket');
const labels = { livre: 'Livre', indisponivel: 'Indisponível' };
const formatted = number => String(number).padStart(2, '0');
const titleFor = number => formatted(number) + ' · ' + palavras[Number(number) - 1];
let numbers = new Map();

let admin = false;
let live = false;
let adapter;
let selection;

for (let number = 1; number <= palavras.length; number++) {
  const button = document.createElement('button');
  const index = document.createElement('small');
  index.textContent = formatted(number);
  const word = document.createElement('span');
  word.textContent = palavras[number - 1];
  const state = document.createElement('small');
  state.className = 'card-state';
  state.setAttribute('aria-hidden', 'true');
  const buyer = document.createElement('small');
  buyer.className = 'card-buyer';
  buyer.hidden = true;
  button.append(index, word, state, buyer);
  button.addEventListener('click', () => openNumber(number).catch(report));
  grid.append(button);
}

function report(error) {
  byId('status').hidden = false;
  byId('status').textContent = error.message;
}

function render() {
  let unavailable = 0;
  for (const [index, button] of Array.from(grid.children).entries()) {
    const number = index + 1;
    const { status = 'livre', name } = numbers.get(number) ?? {};
    if (status === 'indisponivel') unavailable++;
    button.dataset.state = status;
    if (!live) { button.querySelector('.card-state').textContent = 'Aguardando conexão'; button.querySelector('.card-buyer').hidden = true; continue; }
    button.querySelector('.card-state').textContent = labels[status];
    const buyer = button.querySelector('.card-buyer');
    buyer.hidden = status !== 'indisponivel' || !name;
    buyer.textContent = buyer.hidden ? '' : 'Reservado para ' + name;
    button.setAttribute('aria-label', [titleFor(number), labels[status], buyer.textContent].filter(Boolean).join(', '));
  }
  byId('counts').textContent = live
    ? (palavras.length - unavailable) + ' livres · ' + unavailable + ' indisponíveis'
    : '';
  adminButton.textContent = admin ? 'Sair da administração' : 'Área administrativa';
}

async function openNumber(number) {
  const current = numbers.get(number);
  if (!live || !admin) {
    byId('detailsTitle').textContent = titleFor(number);
    const details = byId('detailsText');
    const status = current?.status ?? 'livre';
    if (!live) { delete details.dataset.state; details.textContent = 'Disponibilidade ainda não confirmada. Aguarde a conexão.'; byId('details').showModal(); return; }
    details.dataset.state = status;
    details.textContent = [labels[status], status === 'indisponivel' && current?.name ? 'Reservado para ' + current.name : ''].filter(Boolean).join(' · ');
    byId('details').showModal();
    return;
  }
  if (!adapter) throw Error(connectionMessage());
  const contact = await adapter.contact(number);
  if (!admin) return;
  selection = { number, expectedRevision: contact?.revision ?? null };
  byId('ticketTitle').textContent = titleFor(number) + ' · ' + (current?.name ? 'Reservado' : 'Livre');
  const form = byId('ticketForm');
  form.elements.name.value = current?.name ?? '';
  form.elements.phone.value = contact?.phone ?? '';
  form.elements.note.value = contact?.note ?? '';
  form.querySelector('[value=cancel]').hidden = !current?.name;
  form.querySelector('.error').textContent = '';
  if (!ticket.open) ticket.showModal();
}

document.querySelectorAll('[data-close]').forEach(button =>
  button.addEventListener('click', () => button.closest('dialog').close()));

adminButton.addEventListener('click', async () => {
  try {
    if (admin) await adapter.logout();
    else {
      login.querySelector('.error').textContent = adapter ? '' : connectionMessage();
      login.showModal();
    }
  } catch (error) { report(error); }
});

byId('loginForm').addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const fields = new FormData(form);
  try {
    if (!adapter) throw Error(connectionMessage());
    await adapter.login(fields.get('password'));
    login.close();
  } catch (error) { form.querySelector('.error').textContent = error.message; }
  finally { form.reset(); }
});

byId('ticketForm').addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const fields = new FormData(form);
  const action = event.submitter.value;
  if (action === 'cancel' && !confirm('Liberar essa palavra e excluir os dados privados da reserva?')) return;
  const buttons = Array.from(form.querySelectorAll('button'));
  buttons.forEach(button => { button.disabled = true; });
  try {
    await adapter.change({ ...selection, action, name: fields.get('name'), phone: fields.get('phone'), note: fields.get('note') });
    form.reset();
    ticket.close();
  } catch (error) { form.querySelector('.error').textContent = error.message; }
  finally { buttons.forEach(button => { button.disabled = false; }); }
});
ticket.addEventListener('close', () => byId('ticketForm').reset());


function connectionMessage() {
  return location.protocol === 'file:'
    ? 'Abra o link publicado para consultar a disponibilidade.'
    : 'Não foi possível consultar a disponibilidade. Tente recarregar a página.';
}

function unavailable(message) {
  live = false;

  if (ticket.open) ticket.close();
  byId('status').hidden = false;
  byId('status').textContent = message;
  render();
}

async function start() {
  if (location.protocol === 'file:') {
    unavailable(connectionMessage());
    return;
  }
  const update = data => {
    numbers = data;

    live = true;
    byId('status').textContent = '';
    byId('status').hidden = true;
    render();
  };
  const access = allowed => {
    admin = allowed;
    if (!allowed && ticket.open) ticket.close();
    render();
  };
  const { connect } = await import('./firebase.js?v=rtdb-3');
  adapter = connect(update, access, unavailable);
}
render();
start().catch(() => unavailable(connectionMessage()));

