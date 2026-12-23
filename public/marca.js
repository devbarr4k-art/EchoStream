// Simbolo da EchoStream e tema claro/escuro, usados na home e no painel.
(() => {
  const D = '<path d="M56 9H154A46 46 0 0 1 200 55V118A46 46 0 0 1 181 155L157 194 128 166H56A46 46 0 0 1 10 120V55A46 46 0 0 1 56 9Z"/><path d="M55 65 95 90 55 115Z" fill="currentColor" class="pl"/><path d="M122 66Q138 90 122 114M146 45Q176 90 146 135"/>';
  let n = 0;
  customElements.define('es-marca', class extends HTMLElement {
    connectedCallback() {
      const g = 'esg' + n++;
      this.innerHTML = `<svg viewBox="0 0 210 204" aria-hidden="true" fill="none" stroke="url(#${g})" stroke-width="17" stroke-linecap="round" stroke-linejoin="round"><defs><linearGradient id="${g}" gradientUnits="userSpaceOnUse" x1="20" y1="190" x2="195" y2="15"><stop stop-color="#6f6bff"/><stop offset=".45" stop-color="#9564f4"/><stop offset="1" stop-color="#c78bfb"/></linearGradient></defs>${D.replace('currentColor', `url(#${g})`)}</svg>` + (this.hasAttribute('nome') ? '<span>EchoStream</span>' : '');
    }
  });
  // Malha: o simbolo grande desenhado com simbolos pequenos.
  customElements.define('es-malha', class extends HTMLElement {
    connectedCallback() {
      const g = 'esm' + n++; this.setAttribute('aria-hidden', 'true');
      this.innerHTML = `<svg viewBox="0 0 210 204"><defs><pattern id="${g}p" width="6.4" height="6.4" patternUnits="userSpaceOnUse"><g transform="scale(.0205)" fill="none" stroke="currentColor" stroke-width="26" stroke-linejoin="round">${D}</g></pattern><mask id="${g}m"><g fill="none" stroke="#fff" stroke-width="17" stroke-linecap="round" stroke-linejoin="round">${D.replace('currentColor', '#fff')}</g></mask></defs><rect width="210" height="204" fill="url(#${g}p)" mask="url(#${g}m)"/></svg>`;
    }
  });
  // Monta o botao animado em cima de <a class="bq"> ou <button class="bq"> que so tem o texto.
  const ICONE = { ir: '<path d="M7 4.5v15l12.5-7.5z" fill="currentColor"/>', descer: '<path d="M12 4v15M5 12.5l7 7 7-7" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>' };
  window.vestir = (b) => {
    const nome = b.textContent.trim(), svg = `<svg viewBox="0 0 24 24">${ICONE[b.dataset.icone] || ICONE.ir}</svg>`;
    b.innerHTML = `<span class="qd" aria-hidden="true"></span><span class="ic" aria-hidden="true">${svg}${svg}</span><span class="tt"><span></span><span aria-hidden="true"></span></span>`;
    b.querySelectorAll('.tt span').forEach((t) => { t.textContent = nome; }); return b;
  };
  addEventListener('DOMContentLoaded', () => document.querySelectorAll('.bq').forEach((b) => b.querySelector('.qd') || vestir(b)));
  const raiz = document.documentElement; let salvo; try { salvo = localStorage.getItem('tema'); } catch {}
  const por = (t) => { raiz.dataset.tema = t; document.querySelector('meta[name=theme-color]')?.setAttribute('content', t === 'claro' ? '#ffffff' : '#09090b'); };
  por(salvo === 'claro' ? 'claro' : 'escuro');
  addEventListener('DOMContentLoaded', () => document.querySelectorAll('[data-tema-troca]').forEach((b) => {
    const nome = () => b.setAttribute('aria-label', raiz.dataset.tema === 'claro' ? 'Usar tema escuro' : 'Usar tema claro'); nome();
    b.onclick = () => { por(raiz.dataset.tema === 'claro' ? 'escuro' : 'claro'); try { localStorage.setItem('tema', raiz.dataset.tema); } catch {} nome(); dispatchEvent(new Event('resize')); };
  }));
})();
