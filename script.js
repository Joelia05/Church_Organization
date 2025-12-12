// registered users (persisted)
let registeredUsers = JSON.parse(localStorage.getItem('registeredUsers') || 'null');
if (!registeredUsers) registeredUsers = [{ email: "admin@church.ph", password: "admin123" }];

let currentUser = null; // will hold the logged-in user object

function saveUsers(){
  localStorage.setItem('registeredUsers', JSON.stringify(registeredUsers));
}

// Persistent domain data (PIS / SSS / DRS)
let parishioners = JSON.parse(localStorage.getItem('parishioners') || '[]');
let sacraments = JSON.parse(localStorage.getItem('sacraments') || '[]');
let donations = JSON.parse(localStorage.getItem('donations') || '[]');
let reports = JSON.parse(localStorage.getItem('reports') || '[]');
let audits = JSON.parse(localStorage.getItem('audits') || '[]');

function saveData() {
  localStorage.setItem('parishioners', JSON.stringify(parishioners));
  localStorage.setItem('sacraments', JSON.stringify(sacraments));
  localStorage.setItem('donations', JSON.stringify(donations));
  localStorage.setItem('reports', JSON.stringify(reports));
  localStorage.setItem('audits', JSON.stringify(audits));
}
function renderParishioners() {
  const tbody = document.getElementById('parishionersBody');
  if (!tbody) return;
  tbody.innerHTML = '';
  // apply search filter
  const qEl = document.getElementById('parishionerSearch');
  const q = qEl ? qEl.value.trim().toLowerCase() : '';
  parishioners.forEach((p, idx) => {
    if (q) {
      const hay = (p.name + ' ' + (p.family||'') + ' ' + (p.contact||'')).toLowerCase();
      if (!hay.includes(q)) return;
    }
    const tr = document.createElement('tr');
    const pendingNote = p.pending ? ` <div style="color:#b45309;font-size:12px;">(Pending update)</div>` : '';
    const actions = [];
    // Parish Secretary can create/edit (create handled separately)
    if (currentUser && currentUser.role === 'Parish Secretary') {
      actions.push(`<button class="secondary" onclick="editParishioner(${idx})">Edit</button>`);
      actions.push(`<button class="secondary" onclick="deleteParishioner(${idx})">Delete</button>`);
    }
    // Parish Priest can review pending updates
    if (p.pending && currentUser && currentUser.role === 'Parish Priest') {
      actions.push(`<button class="primary" onclick="reviewPending(${idx})">Review</button>`);
    }
    // display simple view for parishioner role (no actions)
    const actionHtml = actions.join(' ');

    tr.innerHTML = `
      <td>${p.name}${pendingNote}</td>
      <td>${p.family||''}</td>
      <td>${(p.sacraments||[]).join(', ')}</td>
      <td>${p.contact||''}</td>
      <td>${actionHtml}</td>
    `;
    tbody.appendChild(tr);
  });
}

function deleteParishioner(idx){
  if (!currentUser || currentUser.role !== 'Parish Secretary'){
    alert('Only Parish Secretary can delete parishioner profiles.');
    return;
  }
  if (!confirm('Delete this parishioner? This cannot be undone.')) return;
  const p = parishioners.splice(idx,1)[0];
  saveData(); renderParishioners();
  logAudit('delete','parishioner',{name:p.name});
}

function editParishioner(idx){
  if (!currentUser || currentUser.role !== 'Parish Secretary'){
    alert('Only Parish Secretary can edit parishioner profiles.');
    return;
  }
  const p = parishioners[idx];
  modal.style.display = 'flex';
  modalTitle.innerText = 'Edit Parishioner (pending approval)';
  modalBody.innerHTML = `
    <label>Full Name</label>
    <input id="ep_name" value="${p.name}">
    <label>Family</label>
    <input id="ep_family" value="${p.family||''}">
    <label>Contact</label>
    <input id="ep_contact" value="${p.contact||''}">
    <p id="ep_feedback" class="feedback"></p>
    <div style="display:flex;gap:8px;margin-top:8px;">
      <button class="primary" onclick="saveParishionerDirect(${idx})">Save</button>
      <button class="secondary" onclick="saveParishionerPending(${idx})">Save & Submit for Review</button>
    </div>
  `;
}

function saveParishionerDirect(idx){
  if (!currentUser || currentUser.role !== 'Parish Secretary'){ alert('Permission denied'); return; }
  const name = document.getElementById('ep_name').value.trim();
  const family = document.getElementById('ep_family').value.trim();
  const contact = document.getElementById('ep_contact').value.trim();
  const fb = document.getElementById('ep_feedback');
  if (!name){ fb.innerText='Name required'; return; }
  const p = parishioners[idx];
  p.name = name; p.family = family; p.contact = contact;
  saveData(); renderParishioners(); closeModal();
  logAudit('update','parishioner',{name:p.name, by: currentUser.email});
}

function saveParishionerPending(idx){
  const name = document.getElementById('ep_name').value.trim();
  const family = document.getElementById('ep_family').value.trim();
  const contact = document.getElementById('ep_contact').value.trim();
  const fb = document.getElementById('ep_feedback');
  if (!name){ fb.innerText='Name required'; return; }
  const p = parishioners[idx];
  p.pending = { name, family, contact, submittedBy: currentUser ? currentUser.email : 'unknown', date: new Date().toISOString() };
  saveData(); renderParishioners(); closeModal();
}

function reviewPending(idx){
  if (!currentUser || currentUser.role !== 'Parish Priest'){
    alert('Only Parish Priest can review pending updates.');
    return;
  }
  const p = parishioners[idx];
  if (!p.pending){ alert('No pending update'); return; }
  modal.style.display='flex';
  modalTitle.innerText = 'Review Pending Update';
  modalBody.innerHTML = `
    <h4>Current</h4>
    <div><strong>Name:</strong> ${p.name}</div>
    <div><strong>Family:</strong> ${p.family||''}</div>
    <div><strong>Contact:</strong> ${p.contact||''}</div>
    <h4 style="margin-top:12px;">Proposed</h4>
    <div><strong>Name:</strong> ${p.pending.name}</div>
    <div><strong>Family:</strong> ${p.pending.family||''}</div>
    <div><strong>Contact:</strong> ${p.pending.contact||''}</div>
    <p id="rv_feedback" class="feedback"></p>
    <div style="display:flex;gap:8px;margin-top:8px;">
      <button class="primary" onclick="approvePending(${idx})">Approve & Submit Report</button>
      <button class="secondary" onclick="rejectPending(${idx})">Reject</button>
    </div>
  `;
}

function approvePending(idx){
  const p = parishioners[idx];
  if (!p.pending) return;
  // apply pending to record
  p.name = p.pending.name;
  p.family = p.pending.family;
  p.contact = p.pending.contact;
  // create report entry for diocesan review
  const rpt = { parishioner: p.name, changes: p.pending, reviewedBy: currentUser ? currentUser.email : '', status: 'Submitted', date: new Date().toISOString() };
  reports.push(rpt);
  // clear pending
  delete p.pending;
  saveData(); renderParishioners(); renderReports(); closeModal();
  logAudit('approve','parishioner',{name:p.name, by: currentUser ? currentUser.email : ''});
}

function rejectPending(idx){
  const p = parishioners[idx];
  if (!p.pending) return;
  delete p.pending;
  saveData(); renderParishioners(); closeModal();
  logAudit('reject','parishioner',{name:p.name, by: currentUser ? currentUser.email : ''});
}

function renderReports(){
  const tbody = document.getElementById('reportsBody');
  if (!tbody) return;
  tbody.innerHTML = '';
  reports.forEach((r, i) => {
    const tr = document.createElement('tr');
    let action = '';
    if (currentUser && currentUser.role === 'Diocese' && r.status !== 'Verified'){
      action = `<button class="primary" onclick="verifyReport(${i})">Verify</button>`;
    }
    tr.innerHTML = `<td>${r.parishioner}</td><td>${r.changes && r.changes.name ? 'Name change' : 'Update'}</td><td>${r.reviewedBy||''}</td><td>${r.status}</td><td>${action}</td>`;
    tbody.appendChild(tr);
  });
}

function renderAudits(){
  const tbody = document.getElementById('auditBody');
  if (!tbody) return;
  tbody.innerHTML = '';
  audits.slice().reverse().forEach(a => {
    const tr = document.createElement('tr');
    const time = new Date(a.time).toLocaleString();
    tr.innerHTML = `<td>${time}</td><td>${a.user||''}</td><td>${a.action}</td><td>${JSON.stringify(a.details||{})}</td>`;
    tbody.appendChild(tr);
  });
}

function logAudit(action, entity, details){
  const entry = { time: new Date().toISOString(), user: currentUser ? currentUser.email : 'system', action: action + ' ' + entity, details };
  audits.push(entry);
  saveData();
  renderAudits();
}

function verifyReport(i){
  if (!currentUser || currentUser.role !== 'Diocese'){ alert('Only Diocese role can verify reports.'); return; }
  reports[i].status = 'Verified';
  saveData(); renderReports();
}

function renderSacraments() {
  const tbody = document.getElementById('sacramentsBody');
  if (!tbody) return;
  tbody.innerHTML = '';
  sacraments.forEach((s, i) => {
    const tr = document.createElement('tr');
    const actions = [];
    if (currentUser && currentUser.role === 'Parish Secretary' && s.status === 'Pending'){
      actions.push(`<button class="primary" onclick="processSacrament(${i})">Validate / Reserve</button>`);
    }
    if (currentUser && currentUser.role === 'Parish Priest' && s.assignedPriest === currentUser.email){
      if (s.status === 'Scheduled'){
        actions.push(`<button class="primary" onclick="approveSacrament(${i})">Approve & Confirm</button>`);
      }
      if (s.status === 'Confirmed'){
        actions.push(`<button class="secondary" onclick="markSacramentDone(${i})">Mark Done</button>`);
      }
    }
    const actionHtml = actions.join(' ');
    tr.innerHTML = `<td>${s.parishioner}</td><td>${s.type}</td><td>${s.date}</td><td>${s.status||'Pending'}</td><td>${actionHtml}</td>`;
    tbody.appendChild(tr);
  });
}

function processSacrament(i){
  if (!currentUser || currentUser.role !== 'Parish Secretary'){ alert('Only Parish Secretary can process requests.'); return; }
  const s = sacraments[i];
  modal.style.display='flex';
  modalTitle.innerText = 'Process Sacrament Request';
  // build priest options
  const priests = registeredUsers.filter(u=>u.role==='Parish Priest');
  const priestOptions = priests.map(p=>`<option value="${p.email}">${p.displayName||p.email}</option>`).join('');
  
  // get booked dates
  const bookedDates = sacraments.filter(x=>x.status==='Scheduled').map(x=>x.date);
  let calendarHtml = '<div style="margin:12px 0; padding:12px; background:#f9f9f9; border-radius:4px;"><h4>Calendar (Booked dates in red)</h4>';
  const nextMonth = new Date();
  for (let d = 1; d <= 31; d++){
    const date = new Date(nextMonth.getFullYear(), nextMonth.getMonth(), d);
    if (date.getMonth() !== nextMonth.getMonth()) break;
    const dateStr = date.toISOString().split('T')[0];
    const isBooked = bookedDates.includes(dateStr);
    const dayStr = date.toLocaleDateString('en-US', {weekday:'short'});
    const style = isBooked ? 'background:#ffcccc; color:#d32f2f;' : 'background:#e8f5e9; color:#2e7d32;';
    calendarHtml += `<div style="display:inline-block;padding:4px 8px;margin:2px;border-radius:3px;cursor:pointer;${style}" onclick="document.getElementById('proc_date').value='${dateStr}'" title="${dayStr}">${d}</div>`;
  }
  calendarHtml += '</div>';
  
  modalBody.innerHTML = `
    <div><strong>Parishioner:</strong> ${s.parishioner}</div>
    <div><strong>Type:</strong> ${s.type}</div>
    ${calendarHtml}
    <label>Documents Verified</label>
    <input type="checkbox" id="proc_docs">
    <label>Reservation Date</label>
    <input type="date" id="proc_date" value="${s.date}">
    <label>Assign Priest</label>
    <select id="proc_priest">${priestOptions}</select>
    <p id="proc_feedback" class="feedback"></p>
    <div style="display:flex;gap:8px;margin-top:8px;">
      <button class="primary" onclick="reserveSacrament(${i})">Reserve & Assign</button>
      <button class="secondary" onclick="closeModal()">Cancel</button>
    </div>
  `;
}

function reserveSacrament(i){
  const s = sacraments[i];
  const docs = document.getElementById('proc_docs').checked;
  const date = document.getElementById('proc_date').value;
  const priest = document.getElementById('proc_priest').value;
  const fb = document.getElementById('proc_feedback');
  if (!docs){ fb.innerText='Please verify required documents.'; return; }
  // check date conflict
  const conflict = sacraments.find((x,idx)=> idx!==i && x.status==='Scheduled' && x.date === date);
  if (conflict){ if (!confirm('Selected date already has a scheduled sacrament. Reserve anyway?') ) return; }
  s.status = 'Scheduled';
  s.assignedPriest = priest;
  s.reservedDate = date;
  s.processedBy = currentUser.email;
  saveData(); renderSacraments(); closeModal();
  logAudit('schedule','sacrament',{parishioner:s.parishioner,date,priest,by: currentUser.email});
}

function approveSacrament(i){
  if (!currentUser || currentUser.role !== 'Parish Priest'){ alert('Only Parish Priest can approve.'); return; }
  const s = sacraments[i];
  s.status = 'Confirmed';
  s.confirmedBy = currentUser.email;
  s.confirmedDate = new Date().toISOString();
  saveData(); renderSacraments();
  logAudit('approve','sacrament',{parishioner:s.parishioner,by: currentUser.email});
}

function markSacramentDone(i){
  const s = sacraments[i];
  s.status = 'Completed';
  saveData(); renderSacraments();
  logAudit('complete','sacrament',{parishioner:s.parishioner,by: currentUser.email});
}

function renderDonations() {
  const tbody = document.getElementById('donationsBody');
  if (!tbody) return;
  tbody.innerHTML = '';
  donations.forEach((d, i) => {
    const tr = document.createElement('tr');
    const actions = [];
    if (currentUser && currentUser.role === 'Parish Secretary'){
      actions.push(`<button class="secondary" onclick="issueReceipt(${i})">Issue Receipt</button>`);
      actions.push(`<button class="primary" onclick="acknowledgeDonation(${i})">Acknowledge</button>`);
    }
    const actionHtml = actions.join(' ');
    tr.innerHTML = `<td>${d.donor}</td><td>${d.method}</td><td>${d.amount}</td><td>${d.date}</td><td>${actionHtml}</td>`;
    tbody.appendChild(tr);
  });
}

function issueReceipt(i){
  if (!currentUser || currentUser.role !== 'Parish Secretary'){ alert('Only Parish Secretary can issue receipts.'); return; }
  const d = donations[i];
  d.receiptIssued = true;
  d.receiptId = 'R-' + Date.now();
  saveData(); renderDonations();
  logAudit('issue_receipt','donation',{donor:d.donor,amount:d.amount,receipt:d.receiptId,by:currentUser.email});
  alert('Receipt issued: ' + d.receiptId);
}

function acknowledgeDonation(i){
  if (!currentUser || currentUser.role !== 'Parish Secretary'){ alert('Only Parish Secretary can acknowledge donations.'); return; }
  const d = donations[i];
  modal.style.display='flex';
  modalTitle.innerText = 'Create Acknowledgement Letter';
  modalBody.innerHTML = `
    <div><strong>Donor:</strong> ${d.donor}</div>
    <label>Message</label>
    <textarea id="ack_msg" style="width:100%;height:120px">Dear ${d.donor},\n\nThank you for your generous donation of ${d.amount} on ${d.date}.\n\nBlessings,\nChurch</textarea>
    <p id="ack_feedback" class="feedback"></p>
    <div style="display:flex;gap:8px;margin-top:8px;">
      <button class="primary" onclick="sendAcknowledgement(${i})">Send</button>
      <button class="secondary" onclick="closeModal()">Cancel</button>
    </div>
  `;
}

function sendAcknowledgement(i){
  const msg = document.getElementById('ack_msg').value.trim();
  const fb = document.getElementById('ack_feedback');
  if (!msg){ fb.innerText='Message required'; return; }
  const d = donations[i];
  d.acknowledged = true;
  d.ackMessage = msg;
  d.ackSentBy = currentUser ? currentUser.email : 'system';
  saveData(); renderDonations(); closeModal();
  logAudit('acknowledge','donation',{donor:d.donor,by: d.ackSentBy});
  alert('Acknowledgement sent to ' + d.donor);
}

function showWeeklySummary(){
  if (!currentUser || currentUser.role !== 'Parish Priest'){ alert('Only Parish Priest can review.'); return; }
  const now = new Date();
  const weekAgo = new Date(now.getTime() - 7*24*60*60*1000);
  const weeklyDons = donations.filter(d => new Date(d.date) >= weekAgo);
  const total = weeklyDons.reduce((sum,d)=>sum+parseFloat(d.amount||0),0);
  modal.style.display='flex';
  modalTitle.innerText = 'Weekly Donation Summary';
  let list = '';
  weeklyDons.forEach(d=>{ list += `<div>${d.donor}: ${d.amount} (${d.method})</div>`; });
  modalBody.innerHTML = `
    <div><strong>Period:</strong> Last 7 days</div>
    <div><strong>Total Donations:</strong> ${total}</div>
    <div><strong>Count:</strong> ${weeklyDons.length}</div>
    <h4>Breakdown:</h4>
    ${list || '<div class="muted">No donations this week</div>'}
    <p id="ws_feedback" class="feedback"></p>
    <button class="primary" onclick="approveWeeklySummary()">Approve Summary</button>
  `;
}

function approveWeeklySummary(){
  const fb = document.getElementById('ws_feedback');
  const now = new Date();
  const weekAgo = new Date(now.getTime() - 7*24*60*60*1000);
  const weeklyDons = donations.filter(d => new Date(d.date) >= weekAgo);
  weeklyDons.forEach(d=>{ d.approvedBy = currentUser ? currentUser.email : 'system'; });
  saveData();
  fb.style.color='green';
  fb.innerText = 'Weekly summary approved.';
  logAudit('approve','weekly_summary',{donations: weeklyDons.length, by: currentUser.email});
  setTimeout(()=>{ closeModal(); }, 1500);
}

function showFinancialRecord(){
  if (!currentUser || currentUser.role !== 'Parish Priest'){ alert('Only Parish Priest can review.'); return; }
  const totalDonations = donations.reduce((sum,d)=>sum+parseFloat(d.amount||0),0);
  const totalSacraments = sacraments.length;
  const completedSacraments = sacraments.filter(s=>s.status==='Completed').length;
  modal.style.display='flex';
  modalTitle.innerText = 'Financial & Activity Record';
  modalBody.innerHTML = `
    <h4>Financial Summary</h4>
    <div><strong>Total Donations:</strong> ${totalDonations}</div>
    <div><strong>Donation Count:</strong> ${donations.length}</div>
    <h4 style="margin-top:12px;">Sacrament Activity</h4>
    <div><strong>Total Requests:</strong> ${totalSacraments}</div>
    <div><strong>Completed:</strong> ${completedSacraments}</div>
    <div><strong>Scheduled:</strong> ${sacraments.filter(s=>s.status==='Scheduled').length}</div>
    <div><strong>Confirmed:</strong> ${sacraments.filter(s=>s.status==='Confirmed').length}</div>
    <button class="secondary" onclick="closeModal()">Close</button>
  `;
}

function submitReportToDiocese(){
  if (!currentUser || currentUser.role !== 'Parish Priest'){ alert('Only Parish Priest can submit reports.'); return; }
  modal.style.display='flex';
  modalTitle.innerText = 'Submit Report to Diocese';
  const totalDonations = donations.reduce((sum,d)=>sum+parseFloat(d.amount||0),0);
  const totalSacraments = sacraments.length;
  const completedSacraments = sacraments.filter(s=>s.status==='Completed').length;
  modalBody.innerHTML = `
    <label>Report Period</label>
    <input type="month" id="rpt_month" value="${new Date().toISOString().slice(0,7)}">
    <h4>Summary to Submit</h4>
    <div><strong>Total Donations:</strong> ${totalDonations}</div>
    <div><strong>Sacraments Completed:</strong> ${completedSacraments} / ${totalSacraments}</div>
    <label>Additional Notes</label>
    <textarea id="rpt_notes" style="width:100%;height:100px" placeholder="Any notes for diocesan review..."></textarea>
    <p id="rpt_feedback" class="feedback"></p>
    <div style="display:flex;gap:8px;margin-top:8px;">
      <button class="primary" onclick="submitReportConfirm()">Submit Report</button>
      <button class="secondary" onclick="closeModal()">Cancel</button>
    </div>
  `;
}

function submitReportConfirm(){
  const month = document.getElementById('rpt_month').value;
  const notes = document.getElementById('rpt_notes').value.trim();
  const fb = document.getElementById('rpt_feedback');
  if (!month){ fb.innerText='Please select a period.'; return; }
  const totalDonations = donations.reduce((sum,d)=>sum+parseFloat(d.amount||0),0);
  const totalSacraments = sacraments.length;
  const completedSacraments = sacraments.filter(s=>s.status==='Completed').length;
  const rpt = { month, totalDonations, totalSacraments, completedSacraments, notes, submittedBy: currentUser.email, submittedDate: new Date().toISOString() };
  reports.push(rpt);
  saveData();
  fb.style.color='green';
  fb.innerText = 'Report submitted to Diocese.';
  logAudit('submit_report','diocese',{month, by: currentUser.email});
  setTimeout(()=>{ closeModal(); }, 1500);
}

/* ===================== LOGIN ===================== */
function login() {
  const email = loginEmail.value.trim();
  const pass = loginPassword.value.trim();
  const feedback = document.getElementById("loginFeedback");

  feedback.innerText = "";
  loginBtn.disabled = true;
  loginBtn.innerHTML = `Logging in <span class="spinner"></span>`;

  setTimeout(() => {
    const user = registeredUsers.find(u => u.email === email && u.password === pass);

    if (!user) {
      feedback.innerText = "Invalid email or password.";
      loginBtn.disabled = false;
      loginBtn.innerHTML = "Login";
      return;
    }

    // ensure user has role (keep assigned role if exists)
    const roleSelect = document.getElementById('loginRole');
    const selectedRole = roleSelect ? roleSelect.value : null;
    if (!user.role && selectedRole) { user.role = selectedRole; saveUsers(); }

    // successful login
    currentUser = user;
    loginScreen.style.display = "none";
    appContent.style.display = "block";
    loggedUser.innerText = "Logged in as " + (currentUser.displayName || currentUser.email) + " (" + (currentUser.role || 'User') + ")";

    // adjust UI/menu by role
    updateMenuByRole();
    openView("dashboard");

    loginBtn.disabled = false;
    loginBtn.innerHTML = "Login";

    // clear any previous login feedback color
    feedback.style.color = '';

  }, 900);
}

/* ===================== LOGOUT ===================== */
function logout() {
  if (confirm("Are you sure you want to log out?") === false) return;

  appContent.style.display = "none";
  loginScreen.style.display = "flex";

  loginEmail.value = "";
  loginPassword.value = "";
}

/* ===================== SHOW REGISTER FORM ===================== */
function showRegisterForm() {
  showModal("registerUser");
}

/* ===================== VIEW SWITCHING ===================== */
const menuBtns = document.querySelectorAll('.menu button');
const views = document.querySelectorAll('.view');

menuBtns.forEach(btn => {
  btn.addEventListener("click", () => {
    menuBtns.forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    openView(btn.dataset.view);
  });
});

function openView(id) {
  views.forEach(v => v.style.display = "none");
  document.getElementById(id).style.display = "block";
  if (id === 'settings') populateSettings();
}

function updateMenuByRole(){
  if (!currentUser) return;
  const roleViews = {
    'Parishioner': ['dashboard','sacraments','donations'],
    'Parish Secretary': ['dashboard','parishioners','sacraments','donations','settings'],
    'Parish Priest': ['dashboard','parishioners','sacraments','donations','reports','settings'],
    'Diocese': ['dashboard','reports'],
    'Usher': ['dashboard'],
    'Treasurer': ['dashboard','donations','reports'],
    'Auditor': ['dashboard','reports']
  };
  const allowed = roleViews[currentUser.role] || ['dashboard'];
  menuBtns.forEach(btn=>{
    const v = btn.dataset.view;
    if (!v) return;
    btn.style.display = allowed.includes(v) ? '' : 'none';
  });
  // show priest actions card on dashboard if user is parish priest
  const priestCard = document.getElementById('priestActions');
  if (priestCard){
    priestCard.style.display = (currentUser.role === 'Parish Priest') ? 'block' : 'none';
  }
}

/* ===================== MODALS ===================== */
function showModal(type) {
  modal.style.display = "flex";

  if (type === "registerUser") {
    modalTitle.innerText = "Create New Account";
    modalBody.innerHTML = `
      <label>Email</label>
      <input type="email" id="regEmail">

      <label>Password</label>
      <input type="password" id="regPass">

      <p id="regFeedback" class="feedback"></p>

      <button class="primary" onclick="registerUser()" id="regBtn">Register</button>
    `;
  }

  if (type === 'addParishioner'){
    modalTitle.innerText = 'Add Parishioner';
    modalBody.innerHTML = `
      <label>Full Name</label>
      <input id="pi_name">
      <label>Family</label>
      <input id="pi_family">
      <label>Contact</label>
      <input id="pi_contact">
      <p id="pi_feedback" class="feedback"></p>
      <button class="primary" onclick="addParishioner()" id="pi_save">Save</button>
    `;
    return;
  }

  if (type === 'addSacrament'){
    modalTitle.innerText = 'Schedule Sacrament';
    // if logged in as parishioner, pre-fill parishioner name and make readonly
    const preName = (currentUser && currentUser.role === 'Parishioner') ? (currentUser.displayName || currentUser.email) : '';
    const readonlyAttr = preName ? 'readonly' : '';
    modalBody.innerHTML = `
      <label>Parishioner (exact name)</label>
      <input id="ss_parishioner" value="${preName}" ${readonlyAttr}>
      <label>Type</label>
      <select id="ss_type"><option>Baptism</option><option>Marriage</option><option>Confirmation</option></select>
      <label>Date</label>
      <input id="ss_date" type="date">
      <p id="ss_feedback" class="feedback"></p>
      <button class="primary" onclick="addSacrament()" id="ss_save">Schedule</button>
    `;
    return;
  }

  if (type === 'addDonation'){
    modalTitle.innerText = 'Record Donation';
    modalBody.innerHTML = `
      <label>Donor</label>
      <input id="dr_donor">
      <label>Method</label>
      <select id="dr_method"><option>Cash</option><option>Check</option><option>Electronic</option></select>
      <label>Amount</label>
      <input id="dr_amount" type="number">
      <label>Date</label>
      <input id="dr_date" type="date" value="${new Date().toISOString().slice(0,10)}">
      <p id="dr_feedback" class="feedback"></p>
      <button class="primary" onclick="addDonation()" id="dr_save">Save</button>
    `;
    return;
  }
}

function closeModal() {
  modal.style.display = "none";
}

/* ===================== REGISTER USER ===================== */
function registerUser() {
  const email = document.getElementById("regEmail").value.trim();
  const pass = document.getElementById("regPass").value.trim();
  const fb = document.getElementById("regFeedback");
  const btn = document.getElementById("regBtn");
  if (!email || !pass) {
    fb.innerText = "Please fill all fields.";
    return;
  }

  // prevent duplicate registration
  if (registeredUsers.find(u => u.email === email)) {
    fb.innerText = "An account with that email already exists.";
    return;
  }

  btn.disabled = true;
  btn.innerHTML = `Creating <span class="spinner"></span>`;

  setTimeout(() => {
    registeredUsers.push({ email, password: pass, role: 'Parishioner' });
    saveUsers();

    // reset button UI
    btn.disabled = false;
    btn.innerHTML = "Register";

    // Close modal and redirect user to the login form (do NOT auto-login)
    closeModal();
    appContent.style.display = "none";
    loginScreen.style.display = "flex";

    // show a brief success message on the login form and force manual sign-in
    const loginFb = document.getElementById("loginFeedback");
    if (loginFb) {
      loginFb.style.color = "green";
      loginFb.innerText = "Account created. Please sign in with your new credentials.";
    }

    // clear login fields so user types credentials manually
    if (typeof loginEmail !== 'undefined') loginEmail.value = "";
    if (typeof loginPassword !== 'undefined') loginPassword.value = "";
    if (typeof loginEmail !== 'undefined') loginEmail.focus();

  }, 900);
}

/* ===================== PIS / SSS / DRS Handlers ===================== */
function addParishioner(){
  const name = document.getElementById('pi_name').value.trim();
  const family = document.getElementById('pi_family').value.trim();
  const contact = document.getElementById('pi_contact').value.trim();
  const fb = document.getElementById('pi_feedback');
  const btn = document.getElementById('pi_save');
  if (!name){ fb.innerText='Please provide a name.'; return; }
  btn.disabled = true; btn.innerText='Saving...';
  setTimeout(()=>{
    const newP = {name,family,contact,sacraments:[]};
    parishioners.push(newP);
    saveData(); renderParishioners();
    btn.disabled=false; btn.innerText='Save'; closeModal();
    logAudit('create','parishioner',{name:newP.name});
  },400);
}

function addSacrament(){
  const parishioner = document.getElementById('ss_parishioner').value.trim();
  const type = document.getElementById('ss_type').value;
  const date = document.getElementById('ss_date').value;
  const fb = document.getElementById('ss_feedback');
  if (!parishioner || !date){ fb.innerText='Provide parishioner and date.'; return; }
  const entry = {parishioner,type,date,status:'Pending', submittedBy: currentUser ? currentUser.email : 'anonymous'};
  sacraments.push(entry);
  // link to parishioner record if exists
  const p = parishioners.find(x=>x.name===parishioner);
  if (p){ p.sacraments = p.sacraments||[]; p.sacraments.push(type); }
  saveData(); renderSacraments(); renderParishioners(); closeModal();
  logAudit('create','sacrament',{parishioner,type,date,submittedBy: entry.submittedBy});
}

function addDonation(){
  const donor = document.getElementById('dr_donor').value.trim();
  const method = document.getElementById('dr_method').value;
  const amount = document.getElementById('dr_amount').value;
  const date = document.getElementById('dr_date').value;
  const fb = document.getElementById('dr_feedback');
  if (!donor || !amount){ fb.innerText='Provide donor and amount.'; return; }
  donations.push({donor,method,amount,date});
  saveData(); renderDonations(); closeModal();
  logAudit('create','donation',{donor,method,amount,date});
}

/* ===================== SETTINGS (Account) ===================== */
function populateSettings(){
  const emailEl = document.getElementById('set_email');
  const nameEl = document.getElementById('set_name');
  const contactEl = document.getElementById('set_contact');
  if (!emailEl) return;
  if (!currentUser) return;
  emailEl.value = currentUser.email || '';
  nameEl.value = currentUser.displayName || '';
  contactEl.value = currentUser.contact || '';
}

function saveAccountInfo(){
  const name = document.getElementById('set_name').value.trim();
  const contact = document.getElementById('set_contact').value.trim();
  const fb = document.getElementById('set_feedback');
  if (!currentUser){ fb.innerText='No user logged in.'; return; }
  const user = registeredUsers.find(u=>u.email===currentUser.email);
  if (!user){ fb.innerText='User not found.'; return; }
  user.displayName = name;
  user.contact = contact;
  saveUsers();
  currentUser = user;
  loggedUser.innerText = "Logged in as " + (currentUser.displayName || currentUser.email) + " (" + (currentUser.role || 'User') + ")";
  fb.style.color='green'; fb.innerText='Account updated.';
  setTimeout(()=>{ fb.innerText=''; fb.style.color=''; }, 2000);
}

function showChangePassword(){
  modal.style.display='flex';
  modalTitle.innerText='Change Password';
  modalBody.innerHTML = `
    <label>Current Password</label>
    <input type="password" id="cp_current">
    <label>New Password</label>
    <input type="password" id="cp_new">
    <label>Confirm New Password</label>
    <input type="password" id="cp_confirm">
    <p id="cp_feedback" class="feedback"></p>
    <button class="primary" onclick="changePassword()">Change Password</button>
  `;
}

function changePassword(){
  const cur = document.getElementById('cp_current').value.trim();
  const nw = document.getElementById('cp_new').value.trim();
  const cf = document.getElementById('cp_confirm').value.trim();
  const fb = document.getElementById('cp_feedback');
  if (!currentUser){ fb.innerText='No user logged in.'; return; }
  const user = registeredUsers.find(u=>u.email===currentUser.email);
  if (!user){ fb.innerText='User not found.'; return; }
  if (user.password !== cur){ fb.innerText='Current password is incorrect.'; return; }
  if (!nw || nw.length < 4){ fb.innerText='New password must be at least 4 characters.'; return; }
  if (nw !== cf){ fb.innerText='Passwords do not match.'; return; }
  user.password = nw;
  saveUsers();
  fb.style.color='green'; fb.innerText='Password changed.';
  setTimeout(()=>{ closeModal(); fb.style.color=''; },900);
}

// initial render
document.addEventListener('DOMContentLoaded',()=>{
  renderParishioners(); renderSacraments(); renderDonations(); renderReports(); renderAudits();
  // attach search listener
  const ps = document.getElementById('parishionerSearch');
  if (ps) ps.addEventListener('input', ()=> renderParishioners());
});
