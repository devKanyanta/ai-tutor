import ReactMarkdown from 'react-markdown';
import rehypeKatex from 'rehype-katex';
import remarkMath from 'remark-math';

/** One line of notes: inline Markdown and maths, without paragraph spacing. */
export const NotesText: React.FC<{ children: string }> = ({ children }) => (
  <ReactMarkdown remarkPlugins={[remarkMath]} rehypePlugins={[rehypeKatex]} components={{ p: ({ children: inner }) => <>{inner}</> }}>{children}</ReactMarkdown>
);
