/**
 * Um aviso curto no canto da tela, depois de uma ação que fecha o pop-up
 * (ex.: "AV-00014 lançado em Títulos a Pagar"). Mesmo visual do aviso de
 * Títulos a Receber (verde, com o ✓ e o ×). Vai direto no `body`, fora da
 * árvore do React: sobrevive ao pop-up que se desmonta e ao
 * `router.refresh()` que vem logo depois. Some sozinho ou no ×.
 */
export function avisar(texto: string, ms = 7000): void {
  if (typeof document === "undefined") return;
  const el = document.createElement("div");
  el.setAttribute("role", "status");
  el.className =
    "fixed bottom-6 right-6 z-[200] flex max-w-md items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 shadow-elevated transition-opacity duration-300";
  const check = document.createElement("span");
  check.className = "shrink-0 text-emerald-700";
  check.textContent = "✓";
  const msg = document.createElement("span");
  msg.className = "text-sm font-semibold text-emerald-900";
  msg.textContent = texto;
  const fechar = document.createElement("button");
  fechar.type = "button";
  fechar.className = "text-emerald-700 hover:text-emerald-900";
  fechar.setAttribute("aria-label", "Fechar o aviso");
  fechar.textContent = "×";
  fechar.addEventListener("click", () => el.remove());
  el.append(check, msg, fechar);
  document.body.appendChild(el);
  window.setTimeout(() => {
    el.style.opacity = "0";
    window.setTimeout(() => el.remove(), 300);
  }, ms);
}
