export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {}

  const area = document.createElement('textarea');
  area.value = text;
  area.setAttribute('readonly', '');
  area.style.position = 'fixed';
  area.style.top = '0';
  area.style.left = '-9999px';
  area.style.opacity = '0';

  try {
    document.body.append(area);
    area.select();
    area.setSelectionRange(0, area.value.length);
    const exec = (document as unknown as Record<string, unknown>).execCommand;
    return typeof exec === 'function' ? Boolean(exec.call(document, 'copy')) : false;
  } catch {
    return false;
  } finally {
    area.remove();
  }
}
