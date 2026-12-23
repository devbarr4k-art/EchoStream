fetch('/entrada').then((r) => r.json()).then(({ empresa: e }) => { if (e) document.getElementById('emp').textContent = `Responsável: ${e.nome}, ${e.doc}. Contato: ${e.email}.`; }).catch(() => {});
