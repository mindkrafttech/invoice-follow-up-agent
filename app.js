const SAMPLE_CSV_PATH = "sample-invoices.csv";

let invoices = [];

const ledgerBody = document.getElementById("ledgerBody");
const summaryCards = document.getElementById("summaryCards");
const csvInput = document.getElementById("csvInput");
const loadSampleBtn = document.getElementById("loadSampleBtn");
const modeIndicator = document.getElementById("modeIndicator");

const draftPanel = document.getElementById("draftPanel");
const scrim = document.getElementById("scrim");
const closePanelBtn = document.getElementById("closePanelBtn");
const draftStamp = document.getElementById("draftStamp");
const draftMeta = document.getElementById("draftMeta");
const draftSubject = document.getElementById("draftSubject");
const draftBody = document.getElementById("draftBody");
const draftSource = document.getElementById("draftSource");
const copyBtn = document.getElementById("copyBtn");
const regenBtn = document.getElementById("regenBtn");

let activeInvoice = null;

init();

async function init() {
  await loadSample();
  probeMode();
}

async function loadSample() {
  const res = await fetch(SAMPLE_CSV_PATH);
  const text = await res.text();
  invoices = parseCSV(text);
  render();
}

async function probeMode() {
  // Fire a lightweight check so the mode pill reflects whether a live API key is configured.
  try {
    const res = await fetch("/api/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        invoice_id: "PROBE",
        customer: "Probe Co",
        contact_name: "Probe",
        amount: 1000,
        currency: "INR",
        due_date: "2026-01-01",
        days_overdue: 5,
      }),
    });
    const data = await res.json();
    setMode(data.source === "claude" ? "live" : "template");
  } catch (e) {
    setMode("template");
  }
}

function setMode(mode) {
  if (mode === "live") {
    modeIndicator.textContent = "Live · Claude drafting";
    modeIndicator.className = "mode-pill live";
  } else {
    modeIndicator.textContent = "Template mode (no API key set)";
    modeIndicator.className = "mode-pill template";
  }
}

function parseCSV(text) {
  const lines = text.trim().split("\n");
  const headers = lines[0].split(",").map((h) => h.trim());
  return lines.slice(1).map((line) => {
    const cells = line.split(",").map((c) => c.trim());
    const row = {};
    headers.forEach((h, i) => (row[h] = cells[i]));
    return row;
  });
}

function tierFor(daysOverdue) {
  const d = Number(daysOverdue) || 0;
  if (d >= 30) return "urgent";
  if (d >= 14) return "firm";
  if (d >= 1) return "reminder";
  return "ontrack";
}

const TIER_LABEL = {
  urgent: "Urgent",
  firm: "Firm follow-up",
  reminder: "Reminder",
  ontrack: "On track",
};

function render() {
  renderSummary();
  ledgerBody.innerHTML = "";
  invoices.forEach((inv, idx) => {
    const tier = tierFor(inv.days_overdue);
    const row = document.createElement("div");
    row.className = "ledger-row";
    row.innerHTML = `
      <span class="col col-id">${inv.invoice_id}</span>
      <span class="col col-customer">
        <span class="cust-name">${inv.customer}</span><br/>
        <span class="cust-contact">${inv.contact_name || ""}</span>
      </span>
      <span class="col col-amount">${formatAmount(inv)}</span>
      <span class="col col-due">${inv.due_date}<br/>${Number(inv.days_overdue) > 0 ? `${inv.days_overdue}d overdue` : "not yet due"}</span>
      <span class="col col-status"><span class="stamp ${tier}">${TIER_LABEL[tier]}</span></span>
      <span class="col col-action">
        <button class="draft-btn" data-idx="${idx}">Draft →</button>
      </span>
    `;
    ledgerBody.appendChild(row);
  });

  ledgerBody.querySelectorAll(".draft-btn").forEach((btn) => {
    btn.addEventListener("click", () => openDraft(invoices[Number(btn.dataset.idx)], btn));
  });
}

function renderSummary() {
  const counts = { urgent: 0, firm: 0, reminder: 0, ontrack: 0 };
  let totalOutstanding = 0;
  invoices.forEach((inv) => {
    counts[tierFor(inv.days_overdue)]++;
    if (Number(inv.days_overdue) > 0) totalOutstanding += Number(inv.amount) || 0;
  });
  summaryCards.innerHTML = `
    <div class="summary-card"><span class="num">${invoices.length}</span><span class="label">Invoices</span></div>
    <div class="summary-card"><span class="num">${counts.urgent}</span><span class="label">Urgent</span></div>
    <div class="summary-card"><span class="num">₹${(totalOutstanding / 100000).toFixed(1)}L</span><span class="label">Outstanding</span></div>
  `;
}

function formatAmount(inv) {
  const n = Number(inv.amount) || 0;
  return `${inv.currency || "INR"} ${n.toLocaleString("en-IN")}`;
}

async function openDraft(invoice, triggerBtn) {
  activeInvoice = invoice;
  const tier = tierFor(invoice.days_overdue);

  draftPanel.classList.add("open");
  draftPanel.setAttribute("aria-hidden", "false");
  scrim.classList.add("open");
  draftStamp.textContent = TIER_LABEL[tier].toUpperCase();
  draftMeta.textContent = `${invoice.invoice_id} · ${invoice.customer} · ${formatAmount(invoice)}`;
  draftSubject.textContent = "Drafting…";
  draftBody.value = "";
  draftSource.textContent = "";

  await fetchDraft(invoice);
}

async function fetchDraft(invoice) {
  copyBtn.disabled = true;
  regenBtn.disabled = true;
  draftSubject.textContent = "Drafting…";
  draftBody.value = "Thinking through the right tone for this invoice…";
  try {
    const res = await fetch("/api/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(invoice),
    });
    const data = await res.json();
    draftSubject.textContent = data.subject;
    draftBody.value = data.body;
    draftSource.textContent =
      data.source === "claude"
        ? "Drafted live by Claude, tailored to this invoice's tier."
        : "Template-mode draft (add ANTHROPIC_API_KEY to enable live Claude drafting).";
    setMode(data.source === "claude" ? "live" : "template");
  } catch (e) {
    draftSubject.textContent = "Couldn't generate a draft";
    draftBody.value = "Something went wrong reaching the drafting endpoint. Please try again.";
  } finally {
    copyBtn.disabled = false;
    regenBtn.disabled = false;
  }
}

function closeDraft() {
  draftPanel.classList.remove("open");
  draftPanel.setAttribute("aria-hidden", "true");
  scrim.classList.remove("open");
}

closePanelBtn.addEventListener("click", closeDraft);
scrim.addEventListener("click", closeDraft);
copyBtn.addEventListener("click", async () => {
  const text = `Subject: ${draftSubject.textContent}\n\n${draftBody.value}`;
  await navigator.clipboard.writeText(text);
  copyBtn.textContent = "Copied ✓";
  setTimeout(() => (copyBtn.textContent = "Copy draft"), 1400);
});
regenBtn.addEventListener("click", () => activeInvoice && fetchDraft(activeInvoice));

loadSampleBtn.addEventListener("click", loadSample);
csvInput.addEventListener("change", (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    invoices = parseCSV(reader.result);
    render();
  };
  reader.readAsText(file);
});
