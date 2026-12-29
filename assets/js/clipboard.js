globalThis.HRE.copyMail = async function (mail) {
  const text = mail.value;
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Bei verzögerter Ablehnung keinen inzwischen geänderten Entwurf kopieren.
    if (mail.value !== text) return false;
    mail.focus();
    mail.select();
    try {
      return document.execCommand('copy') === true;
    } catch {
      return false;
    }
  }
};
