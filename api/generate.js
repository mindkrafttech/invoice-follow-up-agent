// /api/generate.js
// Vercel serverless function (Node runtime, no dependencies needed — uses global fetch).
// Reads an invoice record, decides an urgency tier, and asks Claude to draft a
// follow-up email matched to that tier. Falls back to a rule-based draft if no
// ANTHROPIC_API_KEY is configured, so the demo still works out of the box.

function tierFor(daysOverdue) {
  const d = Number(daysOverdue) || 0;
  if (d >= 30) return { name: "URGENT", tone: "firm and direct, references potential impact on their account, still professional and never threatening" };
  if (d >= 14) return { name: "FIRM", tone: "clear and a little more assertive than a first reminder, asks for a specific payment date" };
  if (d >= 1) return { name: "REMINDER", tone: "warm, brief, assumes good faith — likely just slipped their mind" };
  return { name: "ON TRACK", tone: "friendly heads-up that a payment is coming due soon" };
}

function fallbackDraft(invoice, tier) {
  const { customer, contact_name, amount, currency, invoice_id, due_date, days_overdue } = invoice;
  const amountStr = `${currency || "INR"} ${Number(amount).toLocaleString("en-IN")}`;
  const openings = {
    "ON TRACK": `Just a quick heads-up that invoice ${invoice_id} for ${amountStr} is coming due on ${due_date}.`,
    REMINDER: `Hope you're doing well! Wanted to flag that invoice ${invoice_id} for ${amountStr} (due ${due_date}) hasn't come through yet — likely just slipped through the cracks.`,
    FIRM: `I'm following up again on invoice ${invoice_id} for ${amountStr}, which is now ${days_overdue} days past its ${due_date} due date. Could you confirm a payment date this week?`,
    URGENT: `Invoice ${invoice_id} for ${amountStr} is now ${days_overdue} days overdue (due ${due_date}). This needs resolving as soon as possible — please let us know today how you'd like to proceed.`,
  };
  return {
    subject: `${tier.name === "URGENT" ? "Action needed: " : ""}Invoice ${invoice_id} — ${amountStr}${tier.name === "ON TRACK" ? " due soon" : " payment follow-up"}`,
    body:
      `Hi ${contact_name || "there"},\n\n${openings[tier.name]}\n\n` +
      `Could you let me know the status, or share an expected payment date? Happy to help if there's anything blocking it on your end.\n\n` +
      `Thanks,\nAccounts Team`,
    tier: tier.name,
    source: "fallback-template",
  };
}

module.exports = async (req, res) => {
  if (req.method !== "POST") {
    res.status(405).json({ error: "Use POST" });
    return;
  }

  let invoice;
  try {
    invoice = typeof req.body === "string" ? JSON.parse(req.body) : req.body;
  } catch (e) {
    res.status(400).json({ error: "Invalid JSON body" });
    return;
  }

  if (!invoice || !invoice.invoice_id) {
    res.status(400).json({ error: "Missing invoice data" });
    return;
  }

  const tier = tierFor(invoice.days_overdue);
  const apiKey = process.env.ANTHROPIC_API_KEY;

  if (!apiKey) {
    res.status(200).json(fallbackDraft(invoice, tier));
    return;
  }

  const amountStr = `${invoice.currency || "INR"} ${Number(invoice.amount).toLocaleString("en-IN")}`;

  const systemPrompt =
    `You are a collections assistant for a fintech company. Draft a short follow-up email ` +
    `about an overdue or upcoming invoice. Tone for this tier ("${tier.name}"): ${tier.tone}. ` +
    `Keep it under 120 words, no markdown, no placeholders like [Your Name]. ` +
    `Sign off as "Accounts Team". Respond ONLY with strict JSON, no preamble, no code fences: ` +
    `{"subject": "...", "body": "..."}`;

  const userPrompt =
    `Customer: ${invoice.customer}\n` +
    `Contact: ${invoice.contact_name || "there"}\n` +
    `Invoice: ${invoice.invoice_id}\n` +
    `Amount: ${amountStr}\n` +
    `Due date: ${invoice.due_date}\n` +
    `Days overdue: ${invoice.days_overdue}\n` +
    `Urgency tier: ${tier.name}`;

  try {
    const response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: "claude-sonnet-5",
        max_tokens: 400,
        system: systemPrompt,
        messages: [{ role: "user", content: userPrompt }],
      }),
    });

    if (!response.ok) {
      const errText = await response.text();
      console.error("Anthropic API error:", errText);
      res.status(200).json(fallbackDraft(invoice, tier));
      return;
    }

    const data = await response.json();
    const rawText = (data.content || [])
      .map((block) => (block.type === "text" ? block.text : ""))
      .join("\n")
      .trim();

    const cleaned = rawText.replace(/^```json\s*|```$/g, "").trim();
    const parsed = JSON.parse(cleaned);

    res.status(200).json({
      subject: parsed.subject,
      body: parsed.body,
      tier: tier.name,
      source: "claude",
    });
  } catch (err) {
    console.error("Generation failed, using fallback:", err);
    res.status(200).json(fallbackDraft(invoice, tier));
  }
};
