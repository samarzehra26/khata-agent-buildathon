/**
 * Khata Agent - Main Application Entry Point
 * Orchestrates DOM events, asynchronous backend data syncing, modal workflows,
 * customer ledger transactions, and dashboard reactivity.
 */

// Global dashboard refresh function
async function loadDashboardData() {
  try {
    const [customersResp, transactionsResp] = await Promise.all([
      API.getCustomers(),
      API.getTransactions()
    ]);

    const customers = customersResp?.data || [];
    const metrics = customersResp?.metrics || {};
    const transactions = transactionsResp?.data || [];

    // Render metrics, tables, and journal
    UI.renderOverviewMetrics(metrics, transactions);
    UI.renderCustomers(customers);
    UI.renderAllTransactions(transactions);
  } catch (error) {
    console.error('Failed to load dashboard data from backend:', error);
    UI.showToast('Could not sync with backend: ' + error.message, 'warning');

    // Show empty states if initial fetch failed
    const tbodyCust = document.getElementById('customers-table-body');
    if (tbodyCust) {
      tbodyCust.innerHTML = `
        <tr>
          <td colspan="6" style="text-align: center; padding: 2.5rem 1rem; color: var(--danger);">
            ⚠️ Error connecting to database: ${UI.escapeHtml(error.message)}
          </td>
        </tr>
      `;
    }
    const tbodyDir = document.getElementById('directory-customers-table-body');
    if (tbodyDir) {
      tbodyDir.innerHTML = `
        <tr>
          <td colspan="6" style="text-align: center; padding: 2.5rem 1rem; color: var(--danger);">
            ⚠️ Error connecting to database: ${UI.escapeHtml(error.message)}
          </td>
        </tr>
      `;
    }
  }
}

document.addEventListener('DOMContentLoaded', () => {
  console.log('Khata Agent (Udhaar Edition) - Initializing live dashboard...');

  // 1. Initial Load of Real Data from Netlify Functions & Neon DB
  loadDashboardData();

  // 2. Sidebar Navigation Click Handling
  const navItems = document.querySelectorAll('.nav-item');
  navItems.forEach(item => {
    item.addEventListener('click', (e) => {
      e.preventDefault();
      const section = item.getAttribute('data-section');
      if (section) {
        UI.switchSection(section);
      }
    });
  });

  // Link in bottom bar to view all customers
  const viewAllLink = document.querySelector('.link-more');
  if (viewAllLink) {
    viewAllLink.addEventListener('click', (e) => {
      e.preventDefault();
      UI.switchSection('customers');
    });
  }

  // 3. Mobile Sidebar Toggle & Backdrop
  const mobileToggle = document.getElementById('mobile-menu-toggle');
  const sidebar = document.getElementById('sidebar');
  const backdrop = document.getElementById('sidebar-backdrop');

  if (mobileToggle && sidebar && backdrop) {
    mobileToggle.addEventListener('click', () => {
      sidebar.classList.toggle('open');
      backdrop.classList.toggle('show');
    });

    backdrop.addEventListener('click', () => {
      sidebar.classList.remove('open');
      backdrop.classList.remove('show');
    });
  }

  // 4. Live Customer Search Input
  const searchInput = document.getElementById('customer-search-input');
  if (searchInput) {
    searchInput.addEventListener('input', (e) => {
      UI.filterCustomers(e.target.value);
    });
  }

  // 5. Add Customer Modal Wiring
  const btnQuickAdd = document.getElementById('btn-quick-add');
  const btnCloseAddModal = document.getElementById('btn-close-add-modal');
  const btnCancelAddModal = document.getElementById('btn-cancel-add-modal');
  const modalAddCustomer = document.getElementById('modal-add-customer');
  const formAddCustomer = document.getElementById('form-add-customer');
  const btnSubmitAddCustomer = document.getElementById('btn-submit-add-customer');

  if (btnQuickAdd) {
    btnQuickAdd.addEventListener('click', () => {
      UI.openAddCustomerModal();
    });
  }

  if (btnCloseAddModal) {
    btnCloseAddModal.addEventListener('click', () => {
      UI.closeAddCustomerModal();
    });
  }

  if (btnCancelAddModal) {
    btnCancelAddModal.addEventListener('click', () => {
      UI.closeAddCustomerModal();
    });
  }

  if (modalAddCustomer) {
    modalAddCustomer.addEventListener('click', (e) => {
      if (e.target === modalAddCustomer) {
        UI.closeAddCustomerModal();
      }
    });
  }

  // Handle Add Customer Form Submit
  if (formAddCustomer) {
    formAddCustomer.addEventListener('submit', async (e) => {
      e.preventDefault();

      const name = document.getElementById('add-cust-name')?.value?.trim();
      const urduName = document.getElementById('add-cust-urdu-name')?.value?.trim();
      const phone = document.getElementById('add-cust-phone')?.value?.trim();
      const openingBal = document.getElementById('add-cust-opening-balance')?.value?.trim();

      if (!name) {
        UI.showToast('Customer name is required.', 'warning');
        return;
      }

      if (btnSubmitAddCustomer) {
        btnSubmitAddCustomer.disabled = true;
        btnSubmitAddCustomer.textContent = 'Saving customer...';
      }

      try {
        const payload = {
          name,
          urdu_name: urduName || undefined,
          phone: phone || undefined,
          opening_balance: openingBal && Number(openingBal) > 0 ? openingBal : undefined
        };

        const result = await API.createCustomer(payload);
        UI.showToast(`Khata created for ${result.data.name}!`, 'success');
        UI.closeAddCustomerModal();
        await loadDashboardData();
      } catch (err) {
        console.error('Error creating customer:', err);
        UI.showToast(err.message || 'Failed to create customer.', 'warning');
      } finally {
        if (btnSubmitAddCustomer) {
          btnSubmitAddCustomer.disabled = false;
          btnSubmitAddCustomer.textContent = 'Save Customer (کھاتہ بنائیں)';
        }
      }
    });
  }

  // 6. Customer Ledger & Record Transaction Modal Wiring
  const modalCustomerLedger = document.getElementById('modal-customer-ledger');
  const btnCloseLedgerModal = document.getElementById('btn-close-ledger-modal');
  const btnDoneLedgerModal = document.getElementById('btn-done-ledger-modal');
  const btnSelectUdhaar = document.getElementById('btn-select-udhaar');
  const btnSelectPayment = document.getElementById('btn-select-payment');
  const formRecordTransaction = document.getElementById('form-record-transaction');
  const btnSubmitTx = document.getElementById('btn-submit-tx');
  const btnWhatsAppReminder = document.getElementById('btn-whatsapp-reminder');

  if (btnWhatsAppReminder) {
    btnWhatsAppReminder.addEventListener('click', (e) => {
      UI.sendWhatsAppReminder(UI.activeCustomer, e);
    });
  }

  if (btnCloseLedgerModal) {
    btnCloseLedgerModal.addEventListener('click', () => {
      UI.closeCustomerLedger();
    });
  }

  if (btnDoneLedgerModal) {
    btnDoneLedgerModal.addEventListener('click', () => {
      UI.closeCustomerLedger();
    });
  }

  if (modalCustomerLedger) {
    modalCustomerLedger.addEventListener('click', (e) => {
      if (e.target === modalCustomerLedger) {
        UI.closeCustomerLedger();
      }
    });
  }

  // Transaction type toggle buttons
  if (btnSelectUdhaar) {
    btnSelectUdhaar.addEventListener('click', () => {
      UI.selectTransactionType('udhaar');
    });
  }

  if (btnSelectPayment) {
    btnSelectPayment.addEventListener('click', () => {
      UI.selectTransactionType('payment');
    });
  }

  // Handle Record Transaction Form Submit
  if (formRecordTransaction) {
    formRecordTransaction.addEventListener('submit', async (e) => {
      e.preventDefault();

      const customerId = document.getElementById('ledger-cust-id')?.value;
      const type = document.getElementById('tx-type-input')?.value || 'udhaar';
      const amountStr = document.getElementById('tx-amount-input')?.value?.trim();
      const description = document.getElementById('tx-desc-input')?.value?.trim();

      if (!customerId) {
        UI.showToast('No customer selected.', 'warning');
        return;
      }

      const amount = Number(amountStr);
      if (!amount || isNaN(amount) || amount <= 0) {
        UI.showToast('Please enter a valid amount greater than 0.', 'warning');
        return;
      }

      if (btnSubmitTx) {
        btnSubmitTx.disabled = true;
        btnSubmitTx.textContent = 'Recording entry...';
      }

      try {
        const payload = {
          customerId,
          type,
          amount: amountStr,
          description: description || undefined,
          idempotencyKey: API.generateUUID()
        };

        const result = await API.recordTransaction(payload);
        const actionLabel = type === 'udhaar' ? 'Udhaar added' : 'Wasooli received';
        UI.showToast(`✓ ${actionLabel}: Rs. ${UI.formatPKR(result.data.amount)}`, 'success');

        // Clear amount and desc inputs
        const amountInput = document.getElementById('tx-amount-input');
        const descInput = document.getElementById('tx-desc-input');
        if (amountInput) amountInput.value = '';
        if (descInput) descInput.value = '';

        // Reload customer ledger view to display updated balance and new row
        await UI.openCustomerLedger(customerId);

        // Refresh dashboard metrics and main customer table in background
        await loadDashboardData();
      } catch (err) {
        console.error('Error recording transaction:', err);
        UI.showToast(err.message || 'Transaction failed.', 'warning');
      } finally {
        if (btnSubmitTx) {
          btnSubmitTx.disabled = false;
          btnSubmitTx.textContent = 'Record Entry (لین دین درج کریں)';
        }
      }
    });
  }

  // 7. Refresh Transactions Journal Button
  const btnRefreshTx = document.getElementById('btn-refresh-transactions');
  if (btnRefreshTx) {
    btnRefreshTx.addEventListener('click', async () => {
      btnRefreshTx.disabled = true;
      btnRefreshTx.textContent = '⟳ Syncing...';
      try {
        await loadDashboardData();
        UI.showToast('Transaction journal refreshed from database.', 'info');
      } finally {
        btnRefreshTx.disabled = false;
        btnRefreshTx.textContent = '⟳ Refresh Journal';
      }
    });
  }

  // 8. Customers Directory Controls & Filtering
  const dirSearchInput = document.getElementById('directory-customer-search-input');
  const btnDirRefresh = document.getElementById('btn-directory-refresh');
  const btnDirAddCustomer = document.getElementById('btn-directory-add-customer');
  const filterBtnAll = document.getElementById('filter-cust-all');
  const filterBtnActive = document.getElementById('filter-cust-active');
  const filterBtnSettled = document.getElementById('filter-cust-settled');

  let activeDirectoryStatus = 'all';

  function updateDirectoryFilters() {
    const q = dirSearchInput ? dirSearchInput.value : '';
    UI.filterCustomersDirectory(q, activeDirectoryStatus);
  }

  function setDirectoryStatusTab(selectedStatus) {
    activeDirectoryStatus = selectedStatus;
    const filterTabs = [
      { btn: filterBtnAll, status: 'all' },
      { btn: filterBtnActive, status: 'active' },
      { btn: filterBtnSettled, status: 'settled' }
    ];

    filterTabs.forEach(tab => {
      if (!tab.btn) return;
      if (tab.status === selectedStatus) {
        tab.btn.classList.add('active-filter-tab');
        tab.btn.style.background = 'var(--primary-light)';
        tab.btn.style.color = 'var(--primary)';
        tab.btn.style.fontWeight = '600';
      } else {
        tab.btn.classList.remove('active-filter-tab');
        tab.btn.style.background = 'var(--bg-surface)';
        tab.btn.style.color = 'var(--text-secondary)';
        tab.btn.style.fontWeight = '500';
      }
    });

    updateDirectoryFilters();
  }

  if (dirSearchInput) {
    dirSearchInput.addEventListener('input', () => {
      updateDirectoryFilters();
    });
  }

  if (filterBtnAll) {
    filterBtnAll.addEventListener('click', () => setDirectoryStatusTab('all'));
  }

  if (filterBtnActive) {
    filterBtnActive.addEventListener('click', () => setDirectoryStatusTab('active'));
  }

  if (filterBtnSettled) {
    filterBtnSettled.addEventListener('click', () => setDirectoryStatusTab('settled'));
  }

  if (btnDirAddCustomer) {
    btnDirAddCustomer.addEventListener('click', () => {
      UI.openAddCustomerModal();
    });
  }

  if (btnDirRefresh) {
    btnDirRefresh.addEventListener('click', async () => {
      btnDirRefresh.disabled = true;
      btnDirRefresh.textContent = '⟳ Syncing...';
      try {
        await loadDashboardData();
        updateDirectoryFilters();
        UI.showToast('Customers directory updated.', 'info');
      } catch (err) {
        UI.showToast('Failed to refresh customers: ' + err.message, 'warning');
      } finally {
        btnDirRefresh.disabled = false;
        btnDirRefresh.textContent = '⟳ Refresh';
      }
    });
  }

  // 9. Global Keyboard Listener (Escape closes any open modal)
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      UI.closeAddCustomerModal();
      UI.closeCustomerLedger();
    }
  });

  // 9. Conversational AI - Helper to execute and render transaction draft confirmation
  async function handleDraftConfirmation(draft, cardElements) {
    const { card, confirmBtn, cancelBtn, actionsContainer, headerPill } = cardElements;
    try {
      const payload = {
        customerId: draft.customerId,
        type: draft.type,
        amount: draft.amount,
        description: draft.description || undefined,
        idempotencyKey: draft.idempotencyKey || API.generateUUID()
      };

      const result = await API.recordTransaction(payload);

      // Update card UI to permanently recorded state
      if (headerPill) {
        headerPill.className = 'draft-status-pill recorded';
        headerPill.textContent = '✓ Saved in Khata (درج شدہ)';
      }
      if (actionsContainer) {
        actionsContainer.innerHTML = `
          <div class="draft-recorded-badge">
            <span class="recorded-icon">✓</span>
            <div>
              <strong>Khatay Mein Darj Ho Gaya!</strong>
              <div class="recorded-meta">Tx ID: ${result.data?.id ? result.data.id.slice(0, 8) + '...' : 'Saved'} &bull; Balance updated</div>
            </div>
          </div>
        `;
      }

      const txLabel = draft.type === 'udhaar' ? 'Udhaar' : 'Wasooli';
      UI.showToast(`✓ ${txLabel} (Rs. ${UI.formatPKR(draft.amount)}) successfully recorded for ${draft.customerName}!`, 'success');

      // Speak successful transaction confirmation
      if (typeof VoiceAgent !== 'undefined' && typeof VoiceAgent.speak === 'function') {
        const spokenType = draft.type === 'udhaar' ? 'udhaar' : 'wasooli';
        const displayAmt = UI.formatPKR(draft.amount).replace(/\.00$/, '');
        const confirmSpoken = `Khatay mein darj ho gaya. ${draft.customerName} ke naam ${displayAmt} rupay ${spokenType} darj ho gaya hai.`;
        VoiceAgent.speak(confirmSpoken, { romanUrdu: confirmSpoken });
      }

      // Refresh dashboard tables and metrics in real time
      await loadDashboardData();
    } catch (err) {
      console.error('Error confirming AI draft transaction:', err);
      // Re-enable buttons for retry
      if (confirmBtn) {
        confirmBtn.disabled = false;
        confirmBtn.innerHTML = `⚠️ Retry Confirm &amp; Save`;
      }
      if (cancelBtn) {
        cancelBtn.disabled = false;
      }
      UI.showToast(err.message || 'Failed to record transaction.', 'warning');
      UI.appendAiMessage(`⚠️ Indraj mein rukawat: ${UI.escapeHtml(err.message)}`, 'incoming', '🤖');
    }
  }

  // Core handler for shopkeeper natural language command
  async function handleAiCommand(rawText) {
    const query = (rawText || '').trim();
    if (!query) {
      UI.showToast('Likhne ke liye koi baat darj karein (Please enter a command).', 'warning');
      return;
    }

    if (query.length > 500) {
      UI.showToast('Command too long (maximum 500 characters).', 'warning');
      UI.appendAiMessage('⚠️ Paighaam 500 characters se chhota hona chahiye (Command too long).', 'incoming', '🤖');
      return;
    }

    // Append shopkeeper's message
    UI.appendAiMessage(query, 'outgoing', '👤');

    // Clear input field and disable submit button while processing
    const aiInputField = document.getElementById('ai-user-input');
    const aiSubmitBtn = document.getElementById('btn-ai-submit');
    if (aiInputField) {
      aiInputField.value = '';
      aiInputField.disabled = true;
    }
    if (aiSubmitBtn) {
      aiSubmitBtn.disabled = true;
    }

    // Show loading state
    UI.showAiLoading();

    try {
      const response = await API.parseCommand(query);
      UI.hideAiLoading();

      if (!response || !response.success) {
        UI.appendAiMessage(response?.message || 'Command samajh nahi aai. Barah-e-karam dobara wazeh likhein.', 'incoming', '🤖');
        return;
      }

      const action = response.action_required;

      if (action === 'confirmation') {
        const draft = response.draft;
        if (!draft) {
          UI.appendAiMessage('Draft tayyar nahi ho saka. Barah-e-karam dobara koshish karein.', 'incoming', '🤖');
          return;
        }

        UI.renderTransactionDraftCard(draft, async (confirmedDraft, elements) => {
          await handleDraftConfirmation(confirmedDraft, elements);
        }, (cancelledDraft) => {
          UI.showToast('Transaction cancelled. No changes made.', 'info');
        });

        // Speak draft readiness (explicit Confirm & Save is still required)
        if (typeof VoiceAgent !== 'undefined' && typeof VoiceAgent.speak === 'function') {
          const typeLabel = draft.type === 'udhaar' ? 'udhaar' : 'wasooli';
          const draftSpoken = `${draft.customerName} ke naam ${UI.formatPKR(draft.amount)} rupay ${typeLabel} ka draft tayyar hai. Tasdeeq karne ke liye Confirm dabayein.`;
          const primaryDraftSpoken = response.parsed?.summary_roman_urdu || draftSpoken;
          VoiceAgent.speak(primaryDraftSpoken, { romanUrdu: response.parsed?.summary_roman_urdu || draftSpoken });
        }

      } else if (action === 'clarification') {
        const candidates = response.customer_match?.candidates || [];
        const parsed = response.parsed || {};

        UI.renderAmbiguousCandidatesCard(candidates, (selectedCandidate) => {
          // Shopkeeper selected one specific customer from candidate list
          if (parsed.intent === 'inquiry') {
            // Render balance inquiry for selected candidate
            UI.renderBalanceInquiryCard({
              customer_id: selectedCandidate.id,
              customer_name: selectedCandidate.name,
              urdu_name: selectedCandidate.urdu_name,
              phone: selectedCandidate.phone,
              current_balance_pkr: selectedCandidate.current_balance || selectedCandidate.balance || '0.00',
              status: selectedCandidate.status
            });
            if (typeof VoiceAgent !== 'undefined' && typeof VoiceAgent.speak === 'function') {
              VoiceAgent.speak(`${selectedCandidate.name} ka baqaya balance ${UI.formatPKR(selectedCandidate.current_balance || selectedCandidate.balance || 0)} rupay hai.`);
            }
          } else if ((parsed.intent === 'udhaar' || parsed.intent === 'payment') && parsed.is_amount_valid) {
            // Check excessive payment for the selected candidate
            let isExcessive = false;
            let excessiveWarning = null;
            if (parsed.intent === 'payment') {
              const candBalNum = Number(selectedCandidate.current_balance || selectedCandidate.balance || 0);
              const candPaisa = Math.round(candBalNum * 100);
              if (parsed.amount_paisa > candPaisa) {
                isExcessive = true;
                excessiveWarning = `Warning: Payment amount (Rs. ${parsed.amount_pkr}) exceeds customer's outstanding balance (Rs. ${candBalNum.toFixed(2)}).`;
              }
            }

            const formulatedDraft = {
              customerId: selectedCandidate.id,
              customerName: selectedCandidate.name,
              type: parsed.intent,
              amount: parsed.amount_pkr,
              amount_paisa: parsed.amount_paisa,
              description: parsed.description || (parsed.intent === 'udhaar' ? 'Udhaar purchase' : 'Cash payment'),
              is_excessive: isExcessive,
              excessive_warning: excessiveWarning
            };

            UI.renderTransactionDraftCard(formulatedDraft, async (confirmedDraft, elements) => {
              await handleDraftConfirmation(confirmedDraft, elements);
            }, (cancelledDraft) => {
              UI.showToast('Transaction cancelled. No changes made.', 'info');
            });

            if (typeof VoiceAgent !== 'undefined' && typeof VoiceAgent.speak === 'function') {
              const typeLabel = parsed.intent === 'udhaar' ? 'udhaar' : 'wasooli';
              const candidateSpoken = `${selectedCandidate.name} ke naam ${UI.formatPKR(parsed.amount_pkr)} rupay ${typeLabel} ka draft tayyar hai. Tasdeeq karne ke liye Confirm dabayein.`;
              const primaryCandidateSpoken = response.parsed?.summary_roman_urdu || candidateSpoken;
              VoiceAgent.speak(primaryCandidateSpoken, { romanUrdu: response.parsed?.summary_roman_urdu || candidateSpoken });
            }
          } else {
            UI.appendAiMessage(`${selectedCandidate.name} muntakhib ho gaye hain. Barah-e-karam raqam (amount) batayein.`, 'incoming', '🤖');
            if (typeof VoiceAgent !== 'undefined' && typeof VoiceAgent.speak === 'function') {
              VoiceAgent.speak(`${selectedCandidate.name} muntakhib ho gaye hain. Barah-e-karam raqam batayein.`);
            }
          }
        });

        // Speak clarification prompt
        if (typeof VoiceAgent !== 'undefined' && typeof VoiceAgent.speak === 'function') {
          VoiceAgent.speak('Aik se zyada customer mile hain. Barah-e-karam list se sahi customer chunein.');
        }

      } else if (action === 'customer_not_found') {
        const searchTerm = response.customer_match?.search_term || response.parsed?.customer_name || '';
        UI.renderCustomerNotFoundCard(searchTerm);
        if (typeof VoiceAgent !== 'undefined' && typeof VoiceAgent.speak === 'function') {
          VoiceAgent.speak(`Customer ${searchTerm || ''} khatay mein mojood nahi hai. Pehle naye customer ko register karein.`);
        }

      } else if (action === 'missing_amount') {
        const notice = response.notice || 'Raqam (amount) wazeh nahi hai. Barah-e-karam raqam batayein (e.g. 500 rupay).';
        UI.appendAiMessage(`⚠️ <strong>Raqam darj nahi hai:</strong> ${UI.escapeHtml(notice)}`, 'incoming', '🤖');
        if (typeof VoiceAgent !== 'undefined' && typeof VoiceAgent.speak === 'function') {
          VoiceAgent.speak(notice);
        }

      } else if (action === 'invalid_amount') {
        const notice = response.notice || 'Raqam ghalat hai. Barah-e-karam sahi raqam darj karein.';
        UI.appendAiMessage(`⚠️ <strong>Ghalat raqam:</strong> ${UI.escapeHtml(notice)}`, 'incoming', '🤖');
        if (typeof VoiceAgent !== 'undefined' && typeof VoiceAgent.speak === 'function') {
          VoiceAgent.speak(notice);
        }

      } else if (action === 'inquiry_result') {
        if (response.inquiry) {
          UI.renderBalanceInquiryCard(response.inquiry);
          if (typeof VoiceAgent !== 'undefined' && typeof VoiceAgent.speak === 'function') {
            const inqSpoken = `${response.inquiry.customer_name} ka baqaya balance ${UI.formatPKR(response.inquiry.current_balance_pkr)} rupay hai.`;
            const primaryInqSpoken = response.parsed?.summary_roman_urdu || inqSpoken;
            VoiceAgent.speak(primaryInqSpoken, { romanUrdu: response.parsed?.summary_roman_urdu || inqSpoken });
          }
        } else {
          UI.appendAiMessage(response.notice || 'Balance inquiry mukammal hui.', 'incoming', '🤖');
          if (typeof VoiceAgent !== 'undefined' && typeof VoiceAgent.speak === 'function') {
            VoiceAgent.speak(response.notice || 'Balance inquiry mukammal hui.');
          }
        }

      } else {
        // Unknown or general greeting
        const msg = response.notice || response.parsed?.summary_roman_urdu || 'Aap ka paighaam samajh nahi aaya. Misaal ke taur par likhein: "Ali ne 500 ka rashan udhaar liya" ya "Ahmed ne 200 wapis kiye".';
        UI.appendAiMessage(msg, 'incoming', '🤖');
        if (typeof VoiceAgent !== 'undefined' && typeof VoiceAgent.speak === 'function') {
          VoiceAgent.speak(msg, { romanUrdu: response.parsed?.summary_roman_urdu || msg });
        }
      }

    } catch (err) {
      UI.hideAiLoading();
      console.error('Error invoking parse-command:', err);
      const errMsg = err.message || 'Gemini service se rabta nahi ho saka.';
      UI.appendAiMessage(`⚠️ <strong>Rukawat:</strong> ${UI.escapeHtml(errMsg)}`, 'incoming', '🤖');
      UI.showToast(errMsg, 'warning');
    } finally {
      if (aiInputField) {
        aiInputField.disabled = false;
        aiInputField.focus();
      }
      if (aiSubmitBtn) {
        aiSubmitBtn.disabled = false;
      }
    }
  }

  // 10. AI Suggestion Chips Click
  const suggestionChips = document.querySelectorAll('.suggestion-chip');
  suggestionChips.forEach(chip => {
    chip.addEventListener('click', () => {
      const promptText = chip.getAttribute('data-prompt');
      if (promptText) {
        const aiInputField = document.getElementById('ai-user-input');
        if (aiInputField) {
          aiInputField.value = promptText;
        }
        handleAiCommand(promptText);
      }
    });
  });

  // 11. Voice Microphone Integration (Web Speech API)
  const voiceBtn = document.getElementById('btn-voice-input') || document.getElementById('btn-mic-placeholder');
  const aiInputField = document.getElementById('ai-user-input');

  if (voiceBtn) {
    if (typeof VoiceAgent !== 'undefined' && VoiceAgent.isSupported()) {
      VoiceAgent.init({
        lang: 'ur-PK',
        onStateChange: (state, details) => {
          if (state === 'listening') {
            voiceBtn.classList.add('recording');
            voiceBtn.setAttribute('title', `Listening in ${details.lang || 'ur-PK'}... (ریکارڈنگ جاری ہے - روکنے کے لیے دوبارہ دبائیں)`);
            voiceBtn.setAttribute('aria-label', 'Stop voice recording');
            if (aiInputField) {
              aiInputField.placeholder = 'Aap ki aawaz suni ja rahi hai... (بولیں...)';
            }
          } else {
            // Idle
            voiceBtn.classList.remove('recording');
            voiceBtn.setAttribute('title', 'Voice Input: Urdu / Roman Urdu / English');
            voiceBtn.setAttribute('aria-label', 'Start voice recording (اردو آواز ریکارڈ کریں)');
            if (aiInputField) {
              aiInputField.placeholder = 'Apne khatay mein kya likhna hai?';
            }

            // If recognition ended with transcript, automatically submit via existing handleAiCommand
            if (details && details.transcriptReceived && !details.userStopped) {
              const currentText = aiInputField ? aiInputField.value.trim() : '';
              if (currentText) {
                handleAiCommand(currentText);
              }
            }
          }
        },
        onTranscript: ({ transcript, isFinal }) => {
          if (aiInputField) {
            aiInputField.value = transcript;
            aiInputField.scrollLeft = aiInputField.scrollWidth;
          }
          if (isFinal && transcript) {
            VoiceAgent.stop();
            handleAiCommand(transcript);
          }
        },
        onError: (err) => {
          if (err.code === 'PERMISSION_DENIED') {
            UI.showToast(err.message, 'warning');
          } else if (err.code === 'LANGUAGE_FALLBACK') {
            UI.showToast(err.message, 'info');
          } else if (err.code === 'NO_SPEECH') {
            UI.showToast(err.message, 'info');
          } else if (err.code === 'UNSUPPORTED_BROWSER' || err.code === 'LANGUAGE_NOT_SUPPORTED') {
            UI.showToast(err.message, 'warning');
          } else if (err.code === 'NETWORK_ERROR') {
            UI.showToast(err.message, 'error');
          } else {
            UI.showToast(err.message, 'warning');
          }
        }
      });

      voiceBtn.addEventListener('click', () => {
        VoiceAgent.toggle();
      });
    } else {
      // Browser does not support Web Speech API
      voiceBtn.setAttribute('title', 'Voice input is not supported in this browser. Please use Google Chrome or Microsoft Edge.');
      voiceBtn.addEventListener('click', () => {
        UI.showToast('Aap ke browser mein Voice Input (Speech Recognition) dastiyaab nahi hai. Barah-e-karam Google Chrome ya Edge istemaal karein.', 'warning');
      });
    }
  }

  // 12. Voice Output Integration (SpeechSynthesis API)
  const muteBtn = document.getElementById('btn-voice-mute');
  const stopSpeechBtn = document.getElementById('btn-voice-stop');
  const muteLabel = document.getElementById('tts-mute-label');
  const speakerIcon = document.getElementById('tts-speaker-icon');

  function updateTtsUi(isMuted, isSpeaking) {
    const isUrduAvailable = Boolean(typeof VoiceAgent !== 'undefined' && VoiceAgent.isUrduVoiceAvailable);

    if (muteBtn) {
      if (!isUrduAvailable) {
        muteBtn.classList.remove('speaking', 'muted');
        muteBtn.classList.add('tts-unavailable');
        muteBtn.setAttribute('title', 'Urdu voice output is not supported on this device/browser. Urdu responses are displayed in text.');
        muteBtn.setAttribute('aria-label', 'Urdu voice output unavailable on this device (آواز اس ڈیوائس پر دستیاب نہیں)');
        if (muteLabel) muteLabel.textContent = 'Voice: N/A';
        if (speakerIcon) {
          speakerIcon.innerHTML = `
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <line x1="1" y1="1" x2="23" y2="23"/>
              <path d="M9 9v3a3 3 0 0 0 5.12 2.12M15 9.34V4a3 3 0 0 0-5.94-.6"/>
              <path d="M17 16.95A7 7 0 0 1 5 12v-2m14 0v2a7 7 0 0 1-.11 1.23"/>
              <line x1="12" y1="19" x2="12" y2="23"/>
              <line x1="8" y1="23" x2="16" y2="23"/>
            </svg>
          `;
        }
      } else if (isMuted) {
        muteBtn.classList.remove('tts-unavailable', 'speaking');
        muteBtn.classList.add('muted');
        muteBtn.setAttribute('title', 'Voice Output: Muted (Click to Unmute)');
        muteBtn.setAttribute('aria-label', 'Unmute spoken responses (آواز چالو کریں)');
        if (muteLabel) muteLabel.textContent = 'Voice: Off';
        if (speakerIcon) {
          speakerIcon.innerHTML = `
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <line x1="1" y1="1" x2="23" y2="23"/>
              <path d="M9 9v3a3 3 0 0 0 5.12 2.12M15 9.34V4a3 3 0 0 0-5.94-.6"/>
              <path d="M17 16.95A7 7 0 0 1 5 12v-2m14 0v2a7 7 0 0 1-.11 1.23"/>
              <line x1="12" y1="19" x2="12" y2="23"/>
              <line x1="8" y1="23" x2="16" y2="23"/>
            </svg>
          `;
        }
      } else {
        muteBtn.classList.remove('tts-unavailable', 'muted');
        if (isSpeaking) {
          muteBtn.classList.add('speaking');
        } else {
          muteBtn.classList.remove('speaking');
        }
        muteBtn.setAttribute('title', 'Voice Output: Enabled (Click to Mute)');
        muteBtn.setAttribute('aria-label', 'Mute spoken responses (آواز بند کریں)');
        if (muteLabel) muteLabel.textContent = 'Voice: On';
        if (speakerIcon) {
          speakerIcon.innerHTML = `
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/>
              <path d="M15.54 8.46a5 5 0 0 1 0 7.07"/>
              <path d="M19.07 4.93a10 10 0 0 1 0 14.14"/>
            </svg>
          `;
        }
      }
    }

    if (stopSpeechBtn) {
      if (isSpeaking && !isMuted && isUrduAvailable) {
        stopSpeechBtn.style.display = 'inline-flex';
      } else {
        stopSpeechBtn.style.display = 'none';
      }
    }
  }

  if (typeof VoiceAgent !== 'undefined' && VoiceAgent.isTtsSupported && VoiceAgent.isTtsSupported()) {
    VoiceAgent.initTts({
      onSpeakStateChange: (isSpeaking) => {
        updateTtsUi(VoiceAgent.isMuted, isSpeaking);
      },
      onVoicesReady: () => {
        updateTtsUi(VoiceAgent.isMuted, VoiceAgent.isSpeaking);
      }
    });

    // Initialize UI with initial state
    updateTtsUi(VoiceAgent.isMuted, false);

    if (muteBtn) {
      muteBtn.addEventListener('click', () => {
        if (!VoiceAgent.isUrduVoiceAvailable) {
          UI.showToast('Urdu voice output is not supported on this device/browser. Urdu responses are displayed in text (اردو آواز اس ڈیوائس پر دستیاب نہیں).', 'info');
          return;
        }
        const isMuted = VoiceAgent.toggleMute();
        updateTtsUi(isMuted, false);
        UI.showToast(isMuted ? 'Voice output muted (آواز بند کر دی گئی ہے).' : 'Voice output enabled (آواز چالو ہے).', 'info');
      });
    }

    if (stopSpeechBtn) {
      stopSpeechBtn.addEventListener('click', () => {
        VoiceAgent.stopSpeaking();
        updateTtsUi(VoiceAgent.isMuted, false);
      });
    }
  } else if (muteBtn) {
    // If browser doesn't support SpeechSynthesis
    muteBtn.classList.add('tts-unavailable');
    muteBtn.setAttribute('title', 'Voice output is not supported by your browser.');
    if (muteLabel) muteLabel.textContent = 'Voice: N/A';
    if (stopSpeechBtn) stopSpeechBtn.style.display = 'none';
  }

  // 13. Conversational AI Form Submission (Live Gemini Backend Integration)
  const aiForm = document.getElementById('ai-input-form');
  if (aiForm) {
    aiForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const aiInputField = document.getElementById('ai-user-input');
      const query = aiInputField ? aiInputField.value : '';
      handleAiCommand(query);
    });
  }
});
