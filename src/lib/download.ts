/**
 * CSV 文字列をファイルとして保存させる（ブラウザのダウンロード）。
 * Excel が UTF-8 と認識できるよう BOM を付ける。
 */
export function downloadCsv(filename: string, csv: string): void {
  const blob = new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  // click 直後に revoke するとダウンロードが始まらないブラウザがあるため、次のタスクで解放する
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
