import { useLayoutEffect, useRef, useState, type HTMLAttributes, type Ref } from "react";

/**
 * For a class such as `overflow-auto`. A tab stop as long as there is something to scroll, so
 * that the arrow keys can move it: Safari makes none of its own.
 */
export function ScrollBox({
  as: Tag = "div",
  ...props
}: HTMLAttributes<HTMLElement> & { as?: "div" | "pre" | "table" }) {
  const box = useRef<HTMLElement>(null);
  const [scrolls, setScrolls] = useState(false);
  const measure = () => {
    const { scrollWidth, clientWidth, scrollHeight, clientHeight } = box.current!;
    setScrolls(scrollWidth > clientWidth || scrollHeight > clientHeight);
  };
  // More text can make the content wider and leave the box as it is.
  useLayoutEffect(measure);
  useLayoutEffect(() => {
    const observer = new ResizeObserver(measure);
    observer.observe(box.current!);
    return () => observer.disconnect();
  }, []);
  return <Tag ref={box as Ref<never>} tabIndex={scrolls ? 0 : undefined} {...props} />;
}
