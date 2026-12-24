// Text someone typed, shown with the line breaks they typed. Always plain text, never HTML.
export function TypedText({ text }: { text: string }) {
  const hasLines = text.includes('\n');
  return <span className={hasLines ? 'typed-text typed-text--lines' : 'typed-text'}>{text}</span>;
}
