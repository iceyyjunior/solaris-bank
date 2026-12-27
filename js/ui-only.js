document.querySelectorAll('[data-ui-only-form]').forEach((form) => {
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const status = form.querySelector('[data-ui-only-status]');
    if (status) status.textContent = form.dataset.message || 'This interface is not connected to a financial service.';
  });
});
