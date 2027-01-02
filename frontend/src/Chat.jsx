import { useLayoutEffect, useRef } from 'react';

// Measure the wrapped text after a width change, even when the draft hasn't changed.
export function MessageInput({ value, ref, ...props }) {
  const local = useRef(null);
  const input = ref ?? local;
  useLayoutEffect(() => {
    const field = input.current;
    const fit = () => {
      const top = field.scrollTop;
      field.style.height = 'auto';
      field.style.height = `${field.scrollHeight + field.offsetHeight - field.clientHeight}px`;
      const typingAtEnd = document.activeElement === field && field.selectionStart === field.value.length;
      field.scrollTop = typingAtEnd ? field.scrollHeight : top;
    };
    fit();
    if (!window.ResizeObserver) return;
    let width = field.clientWidth;
    const observer = new ResizeObserver(() => {
      if (field.clientWidth !== width) {
        width = field.clientWidth;
        fit();
      }
    });
    observer.observe(field);
    return () => observer.disconnect();
  }, [input, value]);

  return <textarea className="messageInput" ref={input} rows={1} value={value} {...props} />;
}

// Only follow the latest messages when the reader hasn't scrolled up.
export function ChatLog({ children, messages, pending, ...props }) {
  const log = useRef(null);
  const following = useRef(true);
  useLayoutEffect(() => {
    const el = log.current;
    const follow = () => {
      if (following.current) el.scrollTop = el.scrollHeight;
    };
    follow();
    if (!window.ResizeObserver) return;
    const observer = new ResizeObserver(follow);
    observer.observe(el);
    if (el.lastElementChild) observer.observe(el.lastElementChild);
    return () => observer.disconnect();
  }, [messages, pending]);

  return (
    <div
      ref={log}
      role="log"
      tabIndex={0}
      aria-live="polite"
      {...props}
      onScroll={({ currentTarget: el }) => {
        following.current = el.scrollHeight - el.scrollTop - el.clientHeight < 48;
      }}
    >
      {children}
    </div>
  );
}
