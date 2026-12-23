// Tela de espera para o OBS: /tela?t=texto&m=minutos&f=1
const q = new URLSearchParams(location.search), fim = Date.now() + Math.min(180, Math.max(0, Number(q.get('m')) || 0)) * 6e4;
document.getElementById('t').textContent = (q.get('t') || 'Já começa').slice(0, 60); if (q.get('f')) document.body.classList.add('t');
const p = document.getElementById('m'), ver = () => { const s = Math.max(0, Math.ceil((fim - Date.now()) / 1000)); p.textContent = s ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : ''; }; ver(); setInterval(ver, 250);
