import { authClient } from './auth.js';

const gateMessage = document.getElementById('authGateMessage');
const appContent = document.getElementById('dashboardContent');
const userName = document.getElementById('userName');
const signOutButton = document.getElementById('signOutButton');

try {
  const result = await authClient.getSession();
  if (result.error) throw result.error;
  const user = result.data?.user || result.data?.session?.user;
  if (!user) {
    window.location.replace('login.html');
  } else {
    if (gateMessage) gateMessage.hidden = true;
    if (appContent) appContent.hidden = false;
    if (userName) userName.textContent = user.name || user.email || 'Customer';
  }
} catch (error) {
  if (gateMessage) {
    gateMessage.hidden = false;
    gateMessage.textContent = 'We could not check your sign-in. Please reload or sign in again.';
  }
  console.error('Unable to load the Solaris account session.', error);
}

signOutButton?.addEventListener('click', async () => {
  signOutButton.disabled = true;
  try {
    const result = await authClient.signOut();
    if (result.error) throw result.error;
    window.location.replace('login.html');
  } catch (error) {
    signOutButton.disabled = false;
    if (gateMessage) {
      gateMessage.hidden = false;
      gateMessage.textContent = 'Sign-out could not be completed. Please try again.';
    }
    console.error('Unable to sign out.', error);
  }
});
