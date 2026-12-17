(() => {
  "use strict";

  const STICKERS = ["🎄", "🎅", "🔔", "⛄"];
  const $ = (id) => document.getElementById(id);
  const state = {
    participants: [], assignment: {}, selectedName: null, verified: false,
    attempts: 0, locked: false, spinning: false, stopped: false, revealed: false,
    currentSecret: null, spinTimer: null
  };

  const els = {
    form: $("participant-form"), name: $("participant-name"), budget: $("participant-budget"),
    formError: $("form-error"), secret: $("secret-reveal"), empty: $("empty-state"),
    list: $("participant-list"), budgetSummary: $("budget-summary"), odd: $("odd-warning"),
    drawCard: $("draw-card"), namePicker: $("name-picker"), verification: $("verification"),
    verifyInstruction: $("verify-instruction"), stickerPicker: $("sticker-picker"),
    verifyError: $("verify-error"), lockPanel: $("lock-panel"), lockMessage: $("lock-message"),
    retry: $("retry-button"), spin: $("spin-button"), noCandidates: $("no-candidates"),
    reelWrap: $("reel-wrap"), reel: $("reel"), reelTrack: $("reel-track"),
    reveal: $("reveal-button"), result: $("result-panel"), resultOwner: $("result-owner"),
    resultName: $("result-name"), resultBudget: $("result-budget"), next: $("next-button"),
    confetti: $("confetti")
  };

  function show(el, yes = true) { el.classList.toggle("hidden", !yes); }
  function clickSound() { beep(600, .07, "square", .055); }
  let audioContext;
  function beep(freq, duration, type = "sine", volume = .12) {
    try {
      audioContext ||= new (window.AudioContext || window.webkitAudioContext)();
      if (audioContext.state === "suspended") audioContext.resume();
      const osc = audioContext.createOscillator(), gain = audioContext.createGain();
      osc.type = type; osc.frequency.value = freq; gain.gain.value = volume;
      osc.connect(gain); gain.connect(audioContext.destination);
      const now = audioContext.currentTime;
      gain.gain.setValueAtTime(volume, now);
      gain.gain.exponentialRampToValueAtTime(.001, now + duration);
      osc.start(now); osc.stop(now + duration);
    } catch (_) { /* El audio es opcional. */ }
  }
  function finishSound() { beep(523, .12); setTimeout(() => beep(784, .2), 120); }

  function randomItem(items) { return items[Math.floor(Math.random() * items.length)]; }
  function stickerFor(name) { return state.participants.find(p => p.name === name)?.sticker || STICKERS[0]; }
  function averageBudget() {
    return state.participants.length
      ? Math.round(state.participants.reduce((sum, p) => sum + p.budget, 0) / state.participants.length)
      : 0;
  }
  function candidatesFor(name) {
    const taken = new Set(Object.values(state.assignment));
    return state.participants.map(p => p.name).filter(n => n !== name && !taken.has(n));
  }
  function resetDraw() {
    state.assignment = {}; state.selectedName = null; state.verified = false;
    state.attempts = 0; state.locked = false; state.spinning = false;
    state.stopped = false; state.revealed = false;
    if (state.spinTimer) clearTimeout(state.spinTimer);
  }
  function renderParticipants() {
    const people = state.participants;
    els.list.replaceChildren();
    people.forEach(({name}) => {
      const li = document.createElement("li"); li.className = "participant-item";
      const label = document.createElement("span"); label.textContent = name;
      const remove = document.createElement("button"); remove.className = "remove-btn";
      remove.type = "button"; remove.textContent = "✕"; remove.setAttribute("aria-label", `Quitar a ${name}`);
      remove.addEventListener("click", () => {
        clickSound(); state.participants = state.participants.filter(p => p.name !== name);
        resetDraw(); render();
      });
      li.append(label, remove); els.list.append(li);
    });
    show(els.empty, people.length === 0);
    show(els.budgetSummary, people.length > 0);
    els.budgetSummary.innerHTML = `💶 Presupuesto sugerido por persona: <strong>${averageBudget()} €</strong><div class="hint">Media de lo que ha propuesto cada uno</div>`;
    show(els.odd, people.length > 0 && people.length % 2 === 1);
    show(els.drawCard, people.length >= 2 && people.length % 2 === 0);
  }
  function renderPicker() {
    els.namePicker.replaceChildren();
    state.participants.forEach(({name}) => {
      const done = Object.prototype.hasOwnProperty.call(state.assignment, name);
      const button = document.createElement("button");
      button.type = "button"; button.className = "name-chip" + (state.selectedName === name ? " selected" : "");
      button.textContent = name + (done ? " ✓" : ""); button.disabled = done;
      button.setAttribute("aria-label", done ? `${name} ya ha girado, no se puede volver a ver` : `Elegir a ${name}`);
      button.addEventListener("click", () => chooseName(name));
      els.namePicker.append(button);
    });
    renderSelection();
  }
  function chooseName(name) {
    if (Object.prototype.hasOwnProperty.call(state.assignment, name)) return;
    clickSound();
    state.selectedName = name; state.verified = false; state.attempts = 0;
    state.locked = false; state.spinning = false; state.stopped = false; state.revealed = false;
    renderPicker();
  }
  function renderSelection() {
    const selected = !!state.selectedName;
    show(els.verification, selected && !state.verified && !state.locked);
    show(els.lockPanel, selected && state.locked);
    show(els.spin, selected && state.verified && !state.spinning && !state.stopped && !state.revealed && candidatesFor(state.selectedName).length > 0);
    show(els.noCandidates, selected && state.verified && !state.spinning && !state.stopped && !state.revealed && candidatesFor(state.selectedName).length === 0);
    show(els.reelWrap, state.spinning);
    show(els.reveal, selected && state.stopped && !state.revealed);
    show(els.result, selected && state.revealed);
    els.verifyInstruction.textContent = `Para confirmar que eres ${state.selectedName}, toca tu sticker secreto:`;
    els.stickerPicker.replaceChildren();
    STICKERS.forEach(sticker => {
      const button = document.createElement("button"); button.type = "button";
      button.className = "sticker-btn"; button.textContent = sticker;
      button.setAttribute("aria-label", `Sticker ${sticker}`);
      button.addEventListener("click", () => trySticker(sticker));
      els.stickerPicker.append(button);
    });
    show(els.verifyError, selected && state.attempts > 0 && !state.locked);
    if (state.attempts > 0 && !state.locked) {
      els.verifyError.textContent = `Ese no es tu sticker. Te queda ${2 - state.attempts} intento${2 - state.attempts === 1 ? "" : "s"}.`;
    }
    if (state.locked) els.lockMessage.textContent = `Has agotado los 2 intentos. Pídele a ${state.selectedName} que vuelva a elegir su nombre.`;
    if (state.revealed) {
      els.resultOwner.textContent = `${state.selectedName}, tu amigo invisible es:`;
      els.resultName.textContent = state.assignment[state.selectedName];
      els.resultBudget.textContent = `Presupuesto sugerido: ${averageBudget()} €`;
    }
  }
  function trySticker(picked) {
    if (!state.selectedName || state.locked) return;
    if (picked === stickerFor(state.selectedName)) {
      clickSound(); state.verified = true; state.attempts = 0;
    } else {
      state.attempts++;
      if (state.attempts >= 2) state.locked = true;
    }
    renderSelection();
  }
  function startSpin() {
    clickSound();
    const candidates = candidatesFor(state.selectedName);
    if (!candidates.length) return;
    state.spinning = true; renderSelection();
    const winner = randomItem(candidates);
    const items = Array.from({length: 59}, () => randomItem(candidates)).concat(winner);
    els.reelTrack.replaceChildren();
    items.forEach((name, i) => {
      const item = document.createElement("div"); item.className = "reel-item";
      item.textContent = i === items.length - 1 ? stickerFor(name) : stickerFor(name);
      els.reelTrack.append(item);
    });
    els.reelTrack.style.transition = "none";
    els.reelTrack.style.transform = "translateX(0px)";
    void els.reelTrack.offsetWidth;
    const winnerCenter = (items.length - 1) * 96 + 48;
    const offset = winnerCenter - els.reel.clientWidth / 2;
    els.reelTrack.style.transition = "transform 4.2s cubic-bezier(.08,.85,.1,1)";
    els.reelTrack.style.transform = `translateX(${-offset}px)`;
    const ticks = [0,250,550,900,1300,1750,2300,3000,3800];
    ticks.forEach((delay, i) => setTimeout(() => beep(420 - i * 10, .07, "square", .045), delay));
    state.spinTimer = setTimeout(() => {
      state.assignment[state.selectedName] = winner;
      state.spinning = false; state.stopped = true;
      const last = els.reelTrack.lastElementChild;
      if (last) { last.textContent = "🎁"; last.classList.add("winner"); }
      renderSelection();
    }, 4200);
  }
  function launchConfetti() {
    const colors = ["#f43f5e", "#f59e0b", "#10b981", "#3b82f6", "#a855f7", "#ec4899"];
    els.confetti.replaceChildren();
    for (let i = 0; i < 60; i++) {
      const piece = document.createElement("span"); piece.className = "confetti-piece";
      piece.style.left = `${Math.random() * 100}%`;
      piece.style.backgroundColor = colors[i % colors.length];
      piece.style.setProperty("--delay", `${Math.random() * .3}s`);
      piece.style.setProperty("--duration", `${1.8 + Math.random()}s`);
      piece.style.transform = `rotate(${Math.random() * 360}deg)`;
      els.confetti.append(piece);
    }
    setTimeout(() => els.confetti.replaceChildren(), 2800);
  }
  function render() { renderParticipants(); renderPicker(); }

  els.form.addEventListener("submit", event => {
    event.preventDefault();
    const name = els.name.value.trim(), budget = Number(els.budget.value);
    show(els.formError, false);
    if (!name) { els.formError.textContent = "Escribe el nombre de la persona."; show(els.formError); return; }
    if (!els.budget.value || !Number.isFinite(budget) || budget <= 0) {
      els.formError.textContent = "Introduce un presupuesto válido mayor que 0 €."; show(els.formError); return;
    }
    if (state.participants.some(p => p.name.toLocaleLowerCase("es") === name.toLocaleLowerCase("es"))) {
      els.formError.textContent = `Ya hay alguien en la lista llamado "${name}". Prueba con otro nombre o apellido.`;
      show(els.formError); return;
    }
    clickSound();
    const used = new Set(state.participants.map(p => p.sticker));
    const free = STICKERS.filter(s => !used.has(s));
    const sticker = randomItem(free.length ? free : STICKERS);
    state.participants.push({name, budget, sticker});
    resetDraw();
    els.name.value = ""; els.budget.value = "";
    els.secret.innerHTML = `<p>${escapeHtml(name)}, este es tu sticker secreto:</p><div class="secret-emoji">${sticker}</div><p class="muted">Memorízalo. No se volverá a mostrar así de claro.</p><button id="memorized-button" class="btn btn-primary" type="button">Ya lo memoricé</button>`;
    show(els.secret); els.form.classList.add("hidden"); els.formError.classList.add("hidden");
    els.secret.querySelector("button").addEventListener("click", () => {
      clickSound(); show(els.secret, false); els.form.classList.remove("hidden"); els.name.focus();
    });
    render();
  });
  els.retry.addEventListener("click", () => {
    clickSound(); state.selectedName = null; state.verified = false; state.attempts = 0; state.locked = false; renderPicker();
  });
  els.spin.addEventListener("click", startSpin);
  els.reveal.addEventListener("click", () => {
    clickSound(); finishSound(); state.revealed = true; renderSelection(); launchConfetti();
  });
  els.next.addEventListener("click", () => {
    clickSound(); state.selectedName = null; state.verified = false; state.attempts = 0;
    state.locked = false; state.spinning = false; state.stopped = false; state.revealed = false;
    renderPicker();
  });

  function escapeHtml(value) {
    return value.replace(/[&<>"']/g, ch => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[ch]));
  }
  render();
})();
