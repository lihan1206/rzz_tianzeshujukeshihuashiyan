document.addEventListener('DOMContentLoaded', () => {
  const loginForm = document.getElementById('loginForm');
  const usernameInput = document.getElementById('username');
  const passwordInput = document.getElementById('password');
  const errorDisplay = document.getElementById('loginError');

  // Check if already logged in
  if (sessionStorage.getItem('tianze_logged_in') === 'true') {
    window.location.href = 'index.html';
  }

  loginForm.addEventListener('submit', (e) => {
    e.preventDefault();
    errorDisplay.textContent = '';

    const username = usernameInput.value.trim();
    const password = passwordInput.value;

    if (!username || !password) {
      errorDisplay.textContent = '请输入账号和密码';
      return;
    }

    // Static auth simulation
    if (username === 'admin' && password === '123456') {
      sessionStorage.setItem('tianze_logged_in', 'true');
      sessionStorage.setItem('tianze_username', username);
      
      const btn = loginForm.querySelector('.login-btn');
      btn.textContent = '登录中...';
      btn.style.opacity = '0.8';

      // Fake delay for realistic feel
      setTimeout(() => {
        window.location.href = 'index.html';
      }, 600);
    } else {
      errorDisplay.textContent = '账号或密码错误，请重试';
      passwordInput.value = '';
      passwordInput.focus();
    }
  });
});
