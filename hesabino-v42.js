(function(){
  "use strict";

  const PATCH_VERSION = "4.2.0";
  const PATCH_KEY = "__hesabino_v42_patch__";

  window[PATCH_KEY] = window[PATCH_KEY] || {
    pendingTransactionMeta: null,
    clipboardButtonVisible: false,
    serviceWorkerRefreshing: false,
    updateToastShown: false
  };

  function safeCall(name, ...args){
    try{
      if(typeof window[name] === "function") return window[name](...args);
    }catch(error){
      console.error(name, error);
    }
  }

  function patchToast(message){
    if(typeof showToast === "function") showToast(message);
    else console.log(message);
  }

  function toEnglishDigits(value){
    return String(value || "")
      .replace(/[۰-۹]/g, d => "۰۱۲۳۴۵۶۷۸۹".indexOf(d))
      .replace(/[٠-٩]/g, d => "٠١٢٣٤٥٦٧٨٩".indexOf(d));
  }

  function cleanNumber(value){
    return Number(
      toEnglishDigits(value)
        .replace(/[,\s٬،+]/g, "")
        .replace(/[^\d.-]/g, "")
        .replace(/-/g, "")
    ) || 0;
  }

  window.tomanFromRial = function(value){
    return Math.round(Number(value || 0) / 10);
  };

  window.rialFromToman = function(value){
    return cleanNumber(value) * 10;
  };

  window.amountToman = function(transaction){
    if(transaction && transaction.amountRial !== undefined && transaction.amountRial !== null){
      return tomanFromRial(transaction.amountRial);
    }

    return Number(transaction?.amount || 0);
  };

  window.amountRial = function(transaction){
    if(transaction && transaction.amountRial !== undefined && transaction.amountRial !== null){
      return Number(transaction.amountRial || 0);
    }

    return Number(transaction?.amount || 0) * 10;
  };

  window.moneyInputValue = function(value){
    return Number(value || 0).toLocaleString("en-US");
  };

  function attachAmountFormatting(input){
    if(!input || input.dataset.hesabinoFormatted === "1") return;

    input.dataset.hesabinoFormatted = "1";
    input.setAttribute("inputmode", "numeric");
    input.setAttribute("dir", "ltr");
    input.style.textAlign = "right";

    input.addEventListener("input", () => {
      const digits = toEnglishDigits(input.value).replace(/\D/g, "");

      input.value = digits
        ? Number(digits).toLocaleString("en-US")
        : "";
    });
  }

  window.initAmountInputs = function(){
    ["txAmount", "accountBalance", "budgetLimit"].forEach(id => {
      attachAmountFormatting(document.getElementById(id));
    });
  };

  function patchVersionUi(){
    let settingsList = document.querySelector("#settings .setting-list");

    if(!settingsList || document.getElementById("appVersion")) return;

    const row = document.createElement("div");
    row.className = "setting";
    row.innerHTML = `
      <div>
        <strong>نسخه حسابینو</strong>
        <small id="appVersion">نسخه ${PATCH_VERSION}</small>
      </div>
      <button class="secondary" type="button" onclick="checkForAppUpdate()">
        بررسی آپدیت
      </button>
    `;

    settingsList.appendChild(row);
  }

  function patchTransactionTypeUi(){
    const typeSelect = document.querySelector("#transactionForm .type-select");
    if(!typeSelect) return;

    if(!typeSelect.querySelector('[data-type="transfer"]')){
      typeSelect.style.gridTemplateColumns = "repeat(3,1fr)";

      const transferButton = document.createElement("button");
      transferButton.type = "button";
      transferButton.className = "transfer";
      transferButton.dataset.type = "transfer";
      transferButton.textContent = "انتقال";
      transferButton.setAttribute("onclick", "selectType(this)");
      typeSelect.appendChild(transferButton);
    }

    const accountField = document.getElementById("txAccount")?.closest(".field");

    if(accountField && !document.getElementById("toAccountField")){
      const field = document.createElement("div");
      field.className = "field hidden";
      field.id = "toAccountField";
      field.innerHTML = `
        <label>حساب مقصد</label>
        <select id="txToAccount"></select>
      `;

      accountField.insertAdjacentElement("afterend", field);
    }

    if(!document.getElementById("hesabinoV42Style")){
      const style = document.createElement("style");
      style.id = "hesabinoV42Style";
      style.textContent = `
        .type-select{grid-template-columns:repeat(3,1fr)!important}
        .type-select .active.transfer{color:#fff;background:var(--blue)}
        #clipboardFab{
          bottom:calc(150px + env(safe-area-inset-bottom))!important;
          background:linear-gradient(135deg,#168fd6,#22acd9)!important;
        }
      `;
      document.head.appendChild(style);
    }
  }

  function patchUi(){
    patchVersionUi();
    patchTransactionTypeUi();
    initAmountInputs();
  }

  window.updateAccountSelect = function(){
    const select = document.getElementById("txAccount");
    const toSelect = document.getElementById("txToAccount");

    const html = accounts.length
      ? accounts.map(account => {
          const last4 = account.last4 ? " • " + escapeHtml(account.last4) : "";
          return `<option value="${account.id}">${escapeHtml(account.name)}${last4}</option>`;
        }).join("")
      : `<option value="">بدون حساب مشخص</option>`;

    if(select) select.innerHTML = html;
    if(toSelect) toSelect.innerHTML = html;
  };

  window.setType = function(type){
    selectedType = type;

    document.querySelectorAll(".type-select button").forEach(button => {
      button.classList.toggle("active", button.dataset.type === type);
    });

    const toField = document.getElementById("toAccountField");
    if(toField){
      toField.classList.toggle("hidden", type !== "transfer");
    }
  };

  window.selectType = function(button){
    setType(button.dataset.type);
  };

  window.extractAmountRial = function(text){
    let normalized = normalizeDigits(text);

    normalized = normalized.replace(/مانده\s*:\s*[\d,،٬\s]+/gi, " ");
    normalized = normalized.replace(/موجودی[\s\S]*/i, " ");

    const tomanPattern = normalized.match(/([\d,،٬\s]{3,})\s*تومان/i);
    if(tomanPattern){
      const amount = parseNumber(tomanPattern[1]);
      if(amount) return amount * 10;
    }

    const melliPattern = normalized.match(
      /(?:برداشت|واریز|واريز|خرید|خريد)\s*:\s*([\d,،٬\s]+)\s*[-+]/
    );
    if(melliPattern){
      const amount = parseNumber(melliPattern[1]);
      if(amount) return amount;
    }

    const pasargadPattern = normalized.match(
      /(?:^|\n)\s*[+\-]\s*([\d,،٬]+)/m
    );
    if(pasargadPattern){
      const amount = parseNumber(pasargadPattern[1]);
      if(amount) return amount;
    }

    const rialPattern = normalized.match(
      /([\d,،٬\s]{4,})\s*(?:ریال|ريال|rial|rls?)/i
    );
    if(rialPattern){
      const amount = parseNumber(rialPattern[1]);
      if(amount) return amount;
    }

    const noUnit = normalized.match(
      /(?:مبلغ|برداشت|واریز|واريز|خرید|خريد|کسر|انتقال|پرداخت)[^\d]{0,12}([\d,،٬]{4,})/i
    );
    if(noUnit){
      const amount = parseNumber(noUnit[1]);
      if(amount) return amount;
    }

    const signed = normalized.match(/(?:^|\n|\s)[+\-]\s*([\d,،٬]{3,})/m);
    if(signed){
      const amount = parseNumber(signed[1]);
      if(amount) return amount;
    }

    return 0;
  };

  window.extractAmount = function(text){
    return tomanFromRial(extractAmountRial(text));
  };

  window.detectBank = function(text, hint = ""){
    if(hint) return hint;

    const lower = String(text || "").toLowerCase();

    if(/بلو|blubank|bluebank/.test(lower)) return "بلوبانک";
    if(/پاسارگاد|pasargad|\bbpi\b|\bpep\b/.test(lower)) return "بانک پاسارگاد";
    if(/ملی|ملي|\bbmi\b/.test(lower)) return "بانک ملی";

    if(/^\d{3}\.\d{3}\.\d+\.\d+\s*[\r\n]+\s*[+\-][\d,]+/m.test(text)){
      return "بانک پاسارگاد";
    }

    return "بانک نامشخص";
  };

  window.detectType = function(text){
    const normalized = normalizeDigits(text);

    const incomeWords =
      /واریز|واريز|بستانکار|افزایش موجودی|افزايش موجودي|دریافت|دريافت|deposit|credit/i;

    const expenseWords =
      /برداشت|خرید|خريد|کسر|بدهکار|انتقال از|پرداخت|کاهش موجودی|کاهش موجودي|withdraw|purchase|debit/i;

    if(incomeWords.test(normalized) && !expenseWords.test(normalized)) return "income";
    if(expenseWords.test(normalized)) return "expense";

    const signMatch = normalized.match(/(?:^|\n)\s*([+\-])\s*[\d,،٬]/m);
    if(signMatch) return signMatch[1] === "+" ? "income" : "expense";

    if(/(^|\n|\s)\+\s*[\d,،٬]+/.test(normalized)) return "income";
    if(/(^|\n|\s)-\s*[\d,،٬]+/.test(normalized)) return "expense";

    return "expense";
  };

  window.extractLast4 = function(text){
    const normalized = normalizeDigits(text);

    const melliAccount = normalized.match(/حساب\s*:\s*(\d{4,})/);
    if(melliAccount){
      return melliAccount[1].slice(-4);
    }

    const masked = normalized.match(/(?:\*{2,}|X{2,}|x{2,})\s*-?\s*(\d{4})\b/);
    if(masked) return masked[1];

    const labelled = normalized.match(
      /(?:کارت|حساب|سپرده)[^\d]{0,20}((?:\d[\s-]*){4,16})/i
    );

    if(labelled){
      const digits = labelled[1].replace(/\D/g, "");
      if(digits.length >= 4) return digits.slice(-4);
    }

    return "";
  };

  window.parseBankSms = async function(text, source = "sms"){
    const bank = detectBank(text);
    const type = detectType(text);
    const amountRialValue = extractAmountRial(text);
    const amount = tomanFromRial(amountRialValue);
    const last4 = extractLast4(text);
    const fingerprint = await smsFingerprint(text);

    if(!amountRialValue) return { error: "مبلغ از متن پیامک شناسایی نشد" };

    if(transactions.some(item => item.smsFingerprint === fingerprint)){
      return { error: "این پیامک قبلاً ثبت شده است" };
    }

    const isPurchase = /خرید|خريد/.test(text);

    return {
      id: generateId("tx"),
      type,
      amount,
      amountRial: amountRialValue,
      title: type === "income"
        ? `واریز ${bank}`
        : isPurchase ? `خرید با ${bank}` : `برداشت ${bank}`,
      category: type === "income" ? "سایر" : isPurchase ? "خرید روزانه" : "سایر",
      accountId: "",
      accountLabel: last4 ? "کارت • " + last4 : bank,
      toAccountId: "",
      toAccountLabel: "",
      source,
      bank,
      last4,
      rawSms: text,
      smsFingerprint: fingerprint,
      note: "استخراج‌شده از پیامک بانکی",
      date: new Date().toISOString(),
      createdAt: new Date().toISOString()
    };
  };

  async function adjustAccountBalance(accountId, deltaToman){
    if(!accountId) return;

    const account = accounts.find(item => item.id === accountId);
    if(!account) return;

    account.balance = Number(account.balance || 0) + Number(deltaToman || 0);
    account.updatedAt = new Date().toISOString();

    await putItem("accounts", account);
  }

  window.reverseTransactionBalance = async function(transaction){
    const value = amountToman(transaction);

    if(transaction.type === "transfer"){
      await adjustAccountBalance(transaction.accountId, value);
      await adjustAccountBalance(transaction.toAccountId, -value);
      return;
    }

    if(transaction.type === "income"){
      await adjustAccountBalance(transaction.accountId, -value);
      return;
    }

    await adjustAccountBalance(transaction.accountId, value);
  };

  window.applyTransactionBalance = async function(transaction){
    const value = amountToman(transaction);

    if(transaction.type === "transfer"){
      await adjustAccountBalance(transaction.accountId, -value);
      await adjustAccountBalance(transaction.toAccountId, value);
      return;
    }

    if(transaction.type === "income"){
      await adjustAccountBalance(transaction.accountId, value);
      return;
    }

    await adjustAccountBalance(transaction.accountId, -value);
  };

  window.openTransaction = function(id = null){
    patchUi();

    editingTransactionId = id;
    document.getElementById("transactionForm").reset();
    updateAccountSelect();

    const transaction = id ? transactions.find(item => item.id === id) : null;

    if(transaction){
      document.getElementById("transactionModalTitle").textContent = "ویرایش تراکنش";
      document.getElementById("transactionSubmit").textContent = "ذخیره تغییرات";
      setType(transaction.type);
      document.getElementById("txAmount").value = moneyInputValue(amountToman(transaction));
      document.getElementById("txTitle").value = transaction.title || "";
      document.getElementById("txCategory").value = transaction.category || "سایر";
      document.getElementById("txAccount").value = transaction.accountId || "";
      if(document.getElementById("txToAccount")){
        document.getElementById("txToAccount").value = transaction.toAccountId || "";
      }
      document.getElementById("txDate").value = dateInputValue(transaction.date || transaction.createdAt);
      document.getElementById("txNote").value = transaction.note || "";
    }else{
      document.getElementById("transactionModalTitle").textContent = "ثبت تراکنش دستی";
      document.getElementById("transactionSubmit").textContent = "ذخیره تراکنش";
      setType("expense");
      document.getElementById("txDate").value = new Date().toISOString().slice(0, 10);
    }

    openModal("transactionModal");
  };

  window.saveTransaction = async function(event){
    event.preventDefault();

    const amount = parseNumber(document.getElementById("txAmount").value);
    const amountRialValue = amount * 10;

    if(!amount) return showToast("مبلغ معتبر وارد کنید");

    if(selectedType === "transfer"){
      const fromAccount = document.getElementById("txAccount").value;
      const toAccount = document.getElementById("txToAccount").value;

      if(!fromAccount || !toAccount){
        return showToast("حساب مبدأ و مقصد را انتخاب کنید");
      }

      if(fromAccount === toAccount){
        return showToast("حساب مبدأ و مقصد نمی‌تواند یکی باشد");
      }
    }

    const oldTransaction = editingTransactionId
      ? transactions.find(item => item.id === editingTransactionId)
      : null;

    if(oldTransaction) await reverseTransactionBalance(oldTransaction);

    const pending = window[PATCH_KEY].pendingTransactionMeta;

    const transaction = {
      id: oldTransaction?.id || generateId("tx"),
      type: selectedType,
      amount,
      amountRial: amountRialValue,
      title: document.getElementById("txTitle").value.trim(),
      category: document.getElementById("txCategory").value,
      accountId: document.getElementById("txAccount").value,
      accountLabel: getAccountLabel(document.getElementById("txAccount").value),
      toAccountId: selectedType === "transfer" ? document.getElementById("txToAccount").value : "",
      toAccountLabel: selectedType === "transfer" ? getAccountLabel(document.getElementById("txToAccount").value) : "",
      source: oldTransaction?.source || pending?.source || "manual",
      bank: oldTransaction?.bank || pending?.bank || "",
      rawSms: oldTransaction?.rawSms || pending?.rawSms || "",
      smsFingerprint: oldTransaction?.smsFingerprint || pending?.smsFingerprint || "",
      last4: oldTransaction?.last4 || pending?.last4 || "",
      note: document.getElementById("txNote").value.trim(),
      date: document.getElementById("txDate").value || new Date().toISOString(),
      createdAt: oldTransaction?.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    await putItem("transactions", transaction);
    await applyTransactionBalance(transaction);

    if(oldTransaction){
      const index = transactions.findIndex(item => item.id === oldTransaction.id);
      transactions[index] = transaction;
    }else{
      transactions.unshift(transaction);
    }

    editingTransactionId = null;
    window[PATCH_KEY].pendingTransactionMeta = null;

    closeModal("transactionModal");
    renderAll();
    showToast(oldTransaction ? "تراکنش ویرایش شد" : "تراکنش ذخیره شد");
  };

  window.transactionHtml = function(transaction, editable = true){
    const income = transaction.type === "income";
    const transfer = transaction.type === "transfer";
    const color = transfer ? "#168fd6" : income ? "#08a678" : "#eb476d";
    const displayAmount = amountToman(transaction);

    return `
      <div class="transaction">
        <div class="transaction-icon" style="color:${color};background:${color}18">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="${income
              ? "M12 19V5m-5 5l5-5 5 5"
              : transfer
                ? "M7 7h13m0 0l-4-4m4 4l-4 4M17 17H4m0 0l4 4m-4-4l4-4"
                : "M12 5v14m5-5l-5 5-5-5"}"/>
          </svg>
        </div>

        <div class="transaction-info">
          <strong>${escapeHtml(transaction.title || (transfer ? "انتقال بین حساب‌ها" : "تراکنش بانکی"))}</strong>
          <small>
            ${escapeHtml(transaction.category || (transfer ? "انتقال" : "سایر"))} •
            ${transaction.source === "shortcut" ? "Shortcuts" : transaction.source === "sms" ? "پیامک" : "دستی"}
            ${transaction.bank ? " • " + escapeHtml(transaction.bank) : ""}
            ${transfer && transaction.toAccountLabel ? " ← " + escapeHtml(transaction.toAccountLabel) : ""}
          </small>
        </div>

        <div class="transaction-amount">
          <strong class="${transfer ? "" : income ? "positive" : "negative"}">
            ${transfer ? "↔" : income ? "+" : "−"}${faNumber(displayAmount)}
          </strong>
          <small>${faDate(transaction.date || transaction.createdAt)}</small>
        </div>

        ${editable ? `
          <div class="actions">
            <button class="mini-btn edit" onclick="openTransaction('${transaction.id}')" aria-label="ویرایش">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M4 20h4l10.5-10.5a2.1 2.1 0 00-3-3L5 17v3z"/>
                <path d="M13.5 6.5l3 3"/>
              </svg>
            </button>

            <button class="mini-btn remove" onclick="deleteTransaction('${transaction.id}')" aria-label="حذف">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>
              </svg>
            </button>
          </div>
        ` : ""}
      </div>
    `;
  };

  window.reviewParsedTransaction = function(transaction){
    if(!transaction) return;

    window[PATCH_KEY].pendingTransactionMeta = {
      source: transaction.source || "sms",
      bank: transaction.bank || "",
      rawSms: transaction.rawSms || "",
      smsFingerprint: transaction.smsFingerprint || "",
      last4: transaction.last4 || ""
    };

    openTransaction();

    setType(transaction.type || "expense");

    document.getElementById("txAmount").value = moneyInputValue(amountToman(transaction));
    document.getElementById("txTitle").value = transaction.title || "";
    document.getElementById("txCategory").value = transaction.category || "سایر";
    document.getElementById("txDate").value = dateInputValue(transaction.date || new Date().toISOString());
    document.getElementById("txNote").value = transaction.note || "استخراج‌شده از پیامک بانکی";

    linkTransactionAccount(transaction);

    if(transaction.accountId){
      document.getElementById("txAccount").value = transaction.accountId;
    }

    closeModal("shortcutModal");
    document.getElementById("parserResult")?.classList.remove("show");
  };

  window.confirmParsed = async function(){
    if(!parsedTransaction) return;

    reviewParsedTransaction(parsedTransaction);
    parsedTransaction = null;
  };

  window.confirmShortcut = async function(){
    if(!shortcutTransaction) return;

    reviewParsedTransaction(shortcutTransaction);
    shortcutTransaction = null;
  };

  window.processClipboardSms = async function(){
    if(!navigator.clipboard || !navigator.clipboard.readText) return;

    let text = "";

    try{
      text = await navigator.clipboard.readText();
    }catch{
      showClipboardButton();
      return;
    }

    if(!text || !text.trim()) return;

    const looksLikeBankSms =
      /ریال|ريال|برداشت|واریز|واريز|خرید|خريد|مانده|موجودی|بلو|پاسارگاد|ملی|^\d{3}\.\d{3}\.\d+\.\d+/im.test(text);

    if(!looksLikeBankSms) return;

    const result = await parseBankSms(text, "shortcut");

    if(result.error){
      navigate("sms");
      document.getElementById("smsInput").value = text;
      showToast(result.error);
      return;
    }

    linkTransactionAccount(result);
    shortcutTransaction = result;

    document.getElementById("shortcutBank").textContent = result.bank;
    document.getElementById("shortcutType").textContent = result.type === "income" ? "واریز" : "برداشت";
    document.getElementById("shortcutAmount").textContent = faNumber(amountToman(result)) + " تومان";
    document.getElementById("shortcutAccount").textContent = result.accountLabel;

    openModal("shortcutModal");
  };

  window.showClipboardButton = function(){
    showToast("برای ثبت پیامک، دکمه آبی خواندن از کلیپ‌بورد را بزنید");

    if(document.getElementById("clipboardFab")) return;

    const button = document.createElement("button");
    button.id = "clipboardFab";
    button.className = "fab";
    button.setAttribute("aria-label", "خواندن پیامک از کلیپ‌بورد");
    button.innerHTML = `
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <rect x="8" y="4" width="8" height="4" rx="1"/>
        <path d="M8 6H6a2 2 0 00-2 2v11a2 2 0 002 2h12a2 2 0 002-2V8a2 2 0 00-2-2h-2"/>
      </svg>
    `;

    button.onclick = async () => {
      try{
        const text = await navigator.clipboard.readText();

        if(!text || !text.trim()){
          showToast("کلیپ‌بورد خالی است");
          return;
        }

        const result = await parseBankSms(text, "shortcut");

        if(result.error){
          navigate("sms");
          document.getElementById("smsInput").value = text;
          showToast(result.error);
          return;
        }

        reviewParsedTransaction(result);
        button.remove();
      }catch{
        showToast("دسترسی به کلیپ‌بورد ممکن نشد؛ متن را دستی بچسبانید");
        navigate("sms");
      }
    };

    document.body.appendChild(button);
  };

  window.activateNewServiceWorker = function(worker){
    if(!worker) return;

    if(!window[PATCH_KEY].updateToastShown){
      window[PATCH_KEY].updateToastShown = true;
      patchToast("نسخه جدید حسابینو در حال نصب است");
    }

    worker.postMessage({ type: "SKIP_WAITING" });
  };

  window.checkForAppUpdate = async function(){
    if(!("serviceWorker" in navigator)){
      showToast("مرورگر از به‌روزرسانی آفلاین پشتیبانی نمی‌کند");
      return;
    }

    try{
      showToast("در حال بررسی نسخه جدید...");

      const registration = await navigator.serviceWorker.getRegistration("./");

      if(!registration){
        await navigator.serviceWorker.register("./sw.js", {
          scope: "./",
          updateViaCache: "none"
        });
        showToast("سیستم به‌روزرسانی فعال شد");
        return;
      }

      await registration.update();

      if(registration.waiting){
        activateNewServiceWorker(registration.waiting);
        return;
      }

      setTimeout(() => {
        if(!registration.installing && !registration.waiting){
          showToast("آخرین نسخه حسابینو نصب است");
        }
      }, 1800);

    }catch(error){
      console.error(error);
      showToast("بررسی آپدیت انجام نشد؛ اتصال اینترنت را بررسی کنید");
    }
  };

  async function upgradeServiceWorker(){
    if(!("serviceWorker" in navigator)) return;

    try{
      const registration = await navigator.serviceWorker.register("./sw.js", {
        scope: "./",
        updateViaCache: "none"
      });

      await registration.update();

      if(registration.waiting && navigator.serviceWorker.controller){
        activateNewServiceWorker(registration.waiting);
      }

      registration.addEventListener("updatefound", () => {
        const newWorker = registration.installing;
        if(!newWorker) return;

        newWorker.addEventListener("statechange", () => {
          if(newWorker.state === "installed" && navigator.serviceWorker.controller){
            activateNewServiceWorker(newWorker);
          }
        });
      });

      navigator.serviceWorker.addEventListener("controllerchange", () => {
        if(window[PATCH_KEY].serviceWorkerRefreshing) return;

        window[PATCH_KEY].serviceWorkerRefreshing = true;
        window.location.reload();
      });

    }catch(error){
      console.error("Service Worker upgrade failed:", error);
    }
  }

  function startPatch(){
    patchUi();

    if(typeof renderAll === "function"){
      renderAll();
    }

    upgradeServiceWorker();

    setTimeout(() => {
      processClipboardSms().catch(console.error);
    }, 700);

    document.addEventListener("visibilitychange", () => {
      if(document.visibilityState === "visible"){
        setTimeout(() => {
          processClipboardSms().catch(console.error);
          checkForAppUpdate().catch(console.error);
        }, 500);
      }
    });

    setInterval(() => {
      checkForAppUpdate().catch(console.error);
    }, 10 * 60 * 1000);
  }

  if(document.readyState === "loading"){
    document.addEventListener("DOMContentLoaded", startPatch);
  }else{
    startPatch();
  }
})();