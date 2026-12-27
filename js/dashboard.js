import { authClient, profileApi } from './auth.js';

const gateMessage = document.getElementById('authGateMessage');
const appContent = document.getElementById('dashboardContent');
const userName = document.getElementById('userName');
const signOutButton = document.getElementById('signOutButton');
const profileStatus = document.getElementById('profileStatus');
const profileDetails = document.getElementById('profileDetails');
const profileSetupForm = document.getElementById('profileSetupForm');
const profileSetupStatus = document.getElementById('profileSetupStatus');
const profileSetupSubmit = document.getElementById('profileSetupSubmit');
const taxIdDisplay = document.getElementById('profileTaxId');
const revealTaxIdButton = document.getElementById('revealTaxId');
let storedTaxId = '';
let taxIdRevealed = false;
let currentUser = null;

function setProfileStatus(message, state = '') {
  if (!profileStatus) return;
  profileStatus.textContent = message;
  profileStatus.dataset.state = state;
  profileStatus.hidden = !message;
}

function renderTaxId() {
  if (!taxIdDisplay) return;
  const tail = storedTaxId.slice(-4);
  taxIdDisplay.textContent = taxIdRevealed ? storedTaxId : `${'•'.repeat(Math.max(4, storedTaxId.length - tail.length))}${tail}`;
  if (revealTaxIdButton) {
    revealTaxIdButton.textContent = taxIdRevealed ? 'Hide' : 'Show';
    revealTaxIdButton.setAttribute('aria-pressed', String(taxIdRevealed));
  }
}

async function loadProfile(user) {
  setProfileStatus('Loading account details…');
  const result = await profileApi.get();
  if (result.error) throw result.error;
  const profile = result.data?.profile || null;
  if (!profile) {
    if (profileSetupForm) profileSetupForm.hidden = false;
    if (profileDetails) profileDetails.hidden = true;
    setProfileStatus('Complete your account details to finish setup.');
    return;
  }

  if (profileSetupForm) profileSetupForm.hidden = true;
  document.getElementById('profileFullName').textContent = profile.full_name || '';
  document.getElementById('profileDateOfBirth').textContent = profile.date_of_birth || '';
  document.getElementById('profileHomeAddress').textContent = profile.home_address || '';
  document.getElementById('profilePhoneNumber').textContent = profile.phone_number || '';
  storedTaxId = profile.tax_id || '';
  renderTaxId();
  if (userName) userName.textContent = profile.full_name || user.name || user.email || 'Customer';
  if (profileDetails) profileDetails.hidden = false;
  setProfileStatus('');
}

revealTaxIdButton?.addEventListener('click', () => {
  taxIdRevealed = !taxIdRevealed;
  renderTaxId();
});

profileSetupForm?.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!profileSetupForm.reportValidity() || !currentUser) return;
  profileSetupSubmit.disabled = true;
  profileSetupStatus.textContent = 'Saving account details…';
  try {
    const result = await profileApi.upsert({
      full_name: document.getElementById('setupFullName').value.trim(),
      date_of_birth: document.getElementById('setupDateOfBirth').value,
      home_address: document.getElementById('setupHomeAddress').value.trim(),
      tax_id: document.getElementById('setupTaxId').value.trim(),
      phone_number: document.getElementById('setupPhoneNumber').value.trim(),
    });
    if (result.error) throw result.error;
    profileSetupForm.reset();
    profileSetupStatus.textContent = '';
    await loadProfile(currentUser);
  } catch {
    profileSetupStatus.textContent = 'Account details could not be saved. Please try again.';
  } finally {
    profileSetupSubmit.disabled = false;
  }
});

try {
  const result = await authClient.getSession();
  if (result.error) throw result.error;
  const sessionData = result.data;
  const user = sessionData?.user || sessionData?.session?.user;
  if (!user) {
    window.location.replace('login.html');
  } else {
    currentUser = user;
    if (gateMessage) gateMessage.hidden = true;
    if (appContent) appContent.hidden = false;
    if (userName) userName.textContent = user.name || user.email || 'Customer';
    try {
      await loadProfile(user);
    } catch {
      setProfileStatus('Account details could not be loaded. Please reload or sign in again.', 'error');
    }
  }
} catch {
  if (gateMessage) {
    gateMessage.hidden = false;
    gateMessage.textContent = 'We could not check your sign-in. Please reload or sign in again.';
  }
}

signOutButton?.addEventListener('click', async () => {
  signOutButton.disabled = true;
  try {
    const result = await authClient.signOut();
    if (result.error) throw result.error;
    window.location.replace('login.html');
  } catch {
    signOutButton.disabled = false;
    if (gateMessage) {
      gateMessage.hidden = false;
      gateMessage.textContent = 'Sign-out could not be completed. Please try again.';
    }
  }
});
