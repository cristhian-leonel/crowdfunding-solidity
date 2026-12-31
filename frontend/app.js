import { network } from "./config.js";
import { CAMPAIGN_ABI, FACTORY_ABI } from "./abi.js";
import { allowedActions, campaignStatus } from "./campaign-state.js";

const { ethers } = window;
const PAGE_SIZE = 10;
const DAY = 24 * 60 * 60;

const STATUS_LABELS = {
  active: "Activa",
  funded: "Meta alcanzada",
  withdrawable: "Pendiente de retiro",
  withdrawn: "Fondos retirados",
  failed: "Meta no alcanzada",
  expired: "Plazo de retiro vencido",
  cancelled: "Cancelada",
};

const ERROR_MESSAGES = {
  EmptyTitle: "Escribe un título para la campaña.",
  TitleTooLong: "El título es demasiado largo. Las tildes y los emojis ocupan más espacio.",
  GoalMustBePositive: "La meta debe ser mayor que cero.",
  DurationMustBePositive: "La duración debe ser mayor que cero.",
  DurationTooLong: "La duración máxima es de 365 días.",
  MinContributionTooHigh: "El aporte mínimo no puede superar la meta.",
  CampaignEnded: "La campaña ya terminó.",
  CampaignNotEnded: "La campaña todavía no termina.",
  CampaignCancelled: "La campaña fue cancelada.",
  ZeroContribution: "El aporte debe ser mayor que cero.",
  BelowMinContribution: "El aporte es menor que el mínimo de la campaña.",
  GoalAlreadyReached: "La campaña ya alcanzó su meta y no acepta más aportes.",
  NotOwner: "Solo el creador de la campaña puede hacer esto.",
  GoalNotReached: "La campaña no alcanzó su meta.",
  GoalReached: "La meta se alcanzó: el creador aún puede retirar.",
  AlreadyWithdrawn: "Los fondos ya fueron retirados.",
  WithdrawalPeriodEnded: "El plazo para retirar ya venció.",
  NothingToRefund: "No tienes aportes por recuperar en esta campaña.",
  InvalidRecipient: "La dirección de destino no es válida.",
  TransferFailed: "La dirección de destino rechazó el ETH.",
};

/** Error cuyo mensaje se puede mostrar tal cual */
class UserError extends Error {}

const $ = (id) => document.getElementById(id);

// Las lecturas usan un RPC público, así la página funciona sin wallet
const readProvider = new ethers.JsonRpcProvider(network.rpcUrl, network.chainId, { staticNetwork: true });
const factory = network.factory && new ethers.Contract(network.factory, FACTORY_ABI, readProvider);

let account = null;
let nextIndex = 0; // campañas que faltan por mostrar, de la más nueva a la más antigua
let loadId = 0; // descarta respuestas de cargas anteriores

// ---------- Utilidades ----------

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter((child) => child != null));
  return node;
}

const shortAddress = (address) => `${address.slice(0, 6)}…${address.slice(-4)}`;
const formatEth = (wei) => `${ethers.formatEther(wei).replace(/\.0$/, "")} ETH`;
const formatDate = (seconds) =>
  new Date(Number(seconds) * 1000).toLocaleString("es", { dateStyle: "medium", timeStyle: "short" });

function parseEth(text) {
  try {
    const value = ethers.parseEther(text.trim().replace(",", "."));
    if (value >= 0n) return value;
  } catch {
    // Se informa abajo
  }
  throw new UserError("Escribe una cantidad de ETH válida, por ejemplo 0.05.");
}

let toastTimer;
function toast(message, { isError = false, sticky = false } = {}) {
  clearTimeout(toastTimer);
  const node = $("toast");
  node.textContent = message;
  node.classList.toggle("error", isError);
  node.hidden = false;
  if (!sticky) toastTimer = setTimeout(() => (node.hidden = true), 7000);
}

function describeError(error) {
  if (error instanceof UserError) return error.message;
  if (error.code === "ACTION_REJECTED" || error.code === 4001) return "Cancelaste la operación en la wallet.";
  if (error.revert) return ERROR_MESSAGES[error.revert.name] ?? `El contrato rechazó la operación: ${error.revert.name}`;
  if (error.code === "INSUFFICIENT_FUNDS" || /insufficient funds|enough funds/i.test(error.message)) {
    return "No tienes ETH suficiente para la cantidad más el gas.";
  }
  console.error(error);
  return "No se pudo completar la operación. Revisa tu conexión e inténtalo de nuevo.";
}

/** Ejecuta una acción con el botón deshabilitado y muestra los errores */
async function run(button, action) {
  button.disabled = true;
  try {
    await action();
  } catch (error) {
    toast(describeError(error), { isError: true });
  } finally {
    button.disabled = false;
  }
}

// ---------- Wallet ----------

function setAccount(address) {
  account = address ? ethers.getAddress(address) : null;
  $("connect").textContent = account ? shortAddress(account) : "Conectar wallet";
}

async function useCorrectNetwork() {
  const chainId = ethers.toQuantity(network.chainId);
  if ((await window.ethereum.request({ method: "eth_chainId" })) === chainId) return;
  try {
    await window.ethereum.request({ method: "wallet_switchEthereumChain", params: [{ chainId }] });
  } catch (error) {
    if (error.code !== 4902) throw error; // 4902: la wallet no conoce la red
    await window.ethereum.request({
      method: "wallet_addEthereumChain",
      params: [
        {
          chainId,
          chainName: network.name,
          rpcUrls: [network.rpcUrl],
          nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
          ...(network.explorer && { blockExplorerUrls: [network.explorer] }),
        },
      ],
    });
  }
}

async function connect() {
  if (!window.ethereum) throw new UserError("Instala una wallet como MetaMask para continuar.");
  const [address] = await window.ethereum.request({ method: "eth_requestAccounts" });
  setAccount(address);
  await useCorrectNetwork();
}

/**
 * Consulta el recibo en el mismo RPC del que luego se leen los datos.
 * waitForTransaction() de ethers depende de que llegue otro bloque y puede no
 * terminar en Hardhat, que solo mina cuando hay transacciones.
 */
async function waitForReceipt(hash) {
  for (;;) {
    const receipt = await readProvider.getTransactionReceipt(hash);
    if (receipt) return receipt;
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
}

/** Simula la transacción, la envía desde la wallet y espera su confirmación */
async function send(address, abi, method, args = [], value = 0n) {
  if (!address) throw new UserError(`Aún no hay un contrato desplegado en ${network.name}.`);
  await connect();

  // La simulación detecta un revert antes de abrir la wallet y sin gastar gas
  const readContract = new ethers.Contract(address, abi, readProvider);
  await readContract[method].staticCall(...args, { from: account, value });

  toast("Confirma la transacción en tu wallet…", { sticky: true });
  // Sin caché de red: la wallet puede haber cambiado de red desde la última operación
  const signer = await new ethers.BrowserProvider(window.ethereum, network.chainId).getSigner(account);
  const tx = await new ethers.Contract(address, abi, signer)[method](...args, { value });
  toast("Transacción enviada. Esperando confirmación…", { sticky: true });
  const receipt = await waitForReceipt(tx.hash);
  if (receipt.status !== 1) throw new UserError("La transacción falló en la red.");
}

// ---------- Campañas ----------

async function loadCampaign(address) {
  const contract = new ethers.Contract(address, CAMPAIGN_ABI, readProvider);
  const [title, owner, goal, deadline, withdrawalDeadline, minContribution, totalRaised, withdrawn, cancelled, contribution] =
    await Promise.all([
      contract.title(),
      contract.owner(),
      contract.goal(),
      contract.deadline(),
      contract.withdrawalDeadline(),
      contract.minContribution(),
      contract.totalRaised(),
      contract.withdrawn(),
      contract.cancelled(),
      account ? contract.contributions(account) : 0n,
    ]);
  return {
    address, title, owner, goal, deadline, withdrawalDeadline, minContribution, totalRaised, withdrawn, cancelled,
    contribution,
  };
}

/** El último bloque puede ser antiguo en una red sin actividad; el reloj local compensa ese atraso */
async function currentTime() {
  const block = await readProvider.getBlock("latest");
  return BigInt(Math.max(block.timestamp, Math.floor(Date.now() / 1000)));
}

function dateText(c, status) {
  if (status === "active" || status === "funded") return `Termina el ${formatDate(c.deadline)}`;
  if (status === "withdrawable") return `El creador puede retirar hasta el ${formatDate(c.withdrawalDeadline)}`;
  if (status === "expired") return `El plazo de retiro venció el ${formatDate(c.withdrawalDeadline)}`;
  if (status === "cancelled") return "Los aportantes pueden recuperar su dinero";
  return `Terminó el ${formatDate(c.deadline)}`;
}

function actionButton(label, className, done, action) {
  const button = el("button", { type: "button", className, textContent: label });
  button.addEventListener("click", () =>
    run(button, async () => {
      await action();
      toast(done);
      await reload();
    }),
  );
  return button;
}

function actionForm(input, label, done, action) {
  const button = el("button", { type: "submit", textContent: label });
  const form = el("form", { className: "inline" }, input, button);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    run(button, async () => {
      await action(input.value);
      toast(done);
      await reload();
    });
  });
  return form;
}

function renderActions(c, now) {
  const allowed = allowedActions(c, { isOwner: c.owner === account, contribution: c.contribution }, now);
  const call = (method, args, value) => send(c.address, CAMPAIGN_ABI, method, args, value);
  const actions = el("div", { className: "actions" });

  if (allowed.contribute) {
    const input = el("input", {
      inputMode: "decimal",
      required: true,
      placeholder: c.minContribution > 0n ? `Mínimo ${ethers.formatEther(c.minContribution)}` : "0.05",
      ariaLabel: "Cantidad a aportar en ETH",
    });
    actions.append(
      actionForm(input, "Aportar ETH", "Aporte recibido. ¡Gracias!", (text) => call("contribute", [], parseEth(text))),
    );
  }
  if (allowed.withdraw) {
    const input = el("input", { value: account, required: true, ariaLabel: "Dirección que recibe los fondos" });
    actions.append(
      actionForm(input, "Retirar fondos", "Fondos retirados.", (to) => {
        if (!ethers.isAddress(to.trim())) throw new UserError("La dirección de destino no es válida.");
        return call("withdraw", [to.trim()]);
      }),
    );
  }
  if (allowed.refund) {
    actions.append(
      actionButton(`Recuperar ${formatEth(c.contribution)}`, "", "Reembolso recibido.", () => call("refund")),
    );
  }
  if (allowed.cancel) {
    actions.append(actionButton("Cancelar campaña", "danger", "Campaña cancelada.", () => call("cancel")));
  }
  return actions.childElementCount ? actions : null;
}

function renderCampaign(c, now) {
  const status = campaignStatus(c, now);
  const percent = Number((c.totalRaised * 100n) / c.goal);

  const contractLink = network.explorer
    ? el("a", { href: `${network.explorer}/address/${c.address}`, target: "_blank", rel: "noopener" }, shortAddress(c.address))
    : shortAddress(c.address);

  return el(
    "article",
    {},
    el(
      "div",
      { className: "campaign-head" },
      el("h2", {}, c.title),
      el("span", { className: `status ${status}` }, STATUS_LABELS[status]),
    ),
    el("p", { className: "amount" }, el("strong", {}, formatEth(c.totalRaised)), ` de ${formatEth(c.goal)} (${percent}%)`),
    el("progress", { max: 100, value: Math.min(percent, 100), ariaLabel: "Progreso hacia la meta" }),
    el(
      "p",
      { className: "muted" },
      `${dateText(c, status)}. Creador: ${c.owner === account ? "tú" : shortAddress(c.owner)}. Contrato: `,
      contractLink,
      ".",
      c.contribution > 0n && status !== "withdrawn" ? ` Tu aporte: ${formatEth(c.contribution)}.` : null,
    ),
    renderActions(c, now),
  );
}

/** Carga la siguiente página. El contrato guarda las campañas por antigüedad y aquí van primero las nuevas */
async function loadPage(id, mine) {
  const size = Math.min(PAGE_SIZE, nextIndex);
  const offset = nextIndex - size;
  const addresses = mine
    ? await factory.getCampaignsByOwner(account, offset, size)
    : await factory.getCampaigns(offset, size);
  const [now, campaigns] = await Promise.all([currentTime(), Promise.all([...addresses].reverse().map(loadCampaign))]);
  if (id !== loadId) return false;

  nextIndex = offset;
  $("campaigns").append(...campaigns.map((c) => renderCampaign(c, now)));
  $("more").hidden = nextIndex === 0;
  return true;
}

async function reload() {
  const id = ++loadId;
  const message = $("list-message");
  const mine = $("filter").value === "mine";

  const showOnly = (text) => {
    $("campaigns").replaceChildren();
    $("more").hidden = true;
    message.textContent = text;
  };

  if (!factory) return showOnly(`Aún no hay un contrato desplegado en ${network.name}.`);
  if (mine && !account) return showOnly("Conecta tu wallet para ver tus campañas.");

  message.textContent = "Cargando campañas…";
  try {
    const count = Number(mine ? await factory.campaignCountByOwner(account) : await factory.campaignCount());
    if (id !== loadId) return;
    if (count === 0) return showOnly("Todavía no hay campañas. Crea la primera.");

    nextIndex = count;
    $("campaigns").replaceChildren();
    if (await loadPage(id, mine)) message.textContent = "";
  } catch (error) {
    console.error(error);
    if (id === loadId) showOnly(`No se pudieron leer las campañas de ${network.name}. Revisa la conexión y actualiza.`);
  }
}

// ---------- Eventos ----------

$("connect").addEventListener("click", (event) =>
  run(event.currentTarget, async () => {
    await connect();
    await reload();
  }),
);
$("refresh").addEventListener("click", (event) => run(event.currentTarget, reload));
$("filter").addEventListener("change", reload);
$("more").addEventListener("click", (event) =>
  run(event.currentTarget, () => loadPage(loadId, $("filter").value === "mine")),
);

$("create").addEventListener("submit", (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  run(form.querySelector("button"), async () => {
    const goal = parseEth(form.goal.value);
    const min = form.min.value.trim() ? parseEth(form.min.value) : 0n;
    await send(network.factory, FACTORY_ABI, "createCampaign", [
      form.elements.title.value.trim(),
      goal,
      Number(form.days.value) * DAY,
      min,
    ]);
    form.reset();
    toast("Campaña creada.");
    await reload();
  });
});

window.ethereum?.on?.("accountsChanged", ([address]) => {
  setAccount(address);
  reload();
});

$("network").textContent = network.name;
// Recupera la sesión si el usuario ya autorizó esta página; no abre la wallet
const [authorized] = (await window.ethereum?.request({ method: "eth_accounts" }).catch(() => [])) ?? [];
setAccount(authorized);
reload();
