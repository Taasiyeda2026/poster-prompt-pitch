import { openDashboardSession } from '../core/cloud/dashboard-login.js';

export function dashboardLogin(options) {
  return openDashboardSession('https://taasiyeda2026.github.io/dashboard_system/spin-off-bridge.html', {
    name:'spin-off-poster-dashboard-login', messageType:'spin-off:session',
  }, options);
}
