import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { SearchIcon } from './icons';
import styles from './PageHeader.module.css';

interface PageHeaderProps {
  title: string;
  subtitle: ReactNode;
  /** 右側の操作（検索欄・ボタン） */
  children?: ReactNode;
}

/** 画面上部の見出し（タイトル・説明）と操作群 */
export function PageHeader({ title, subtitle, children }: PageHeaderProps) {
  return (
    <header className={styles.header}>
      <div className={styles.titleBlock}>
        <h1 className={styles.title}>{title}</h1>
        <p className={styles.subtitle}>{subtitle}</p>
      </div>
      <div className={styles.actions}>{children}</div>
    </header>
  );
}

interface SearchFieldProps {
  value: string;
  onChange: (value: string) => void;
  /** スクリーンリーダー向けのラベル */
  label: string;
  placeholder: string;
}

export function SearchField({ value, onChange, label, placeholder }: SearchFieldProps) {
  return (
    <label className={styles.search}>
      <SearchIcon />
      <span className="visually-hidden">{label}</span>
      <input type="search" placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

/** 見出し右側のボタン */
export function HeaderButton({ className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" className={className ? `${styles.button} ${className}` : styles.button} {...rest} />;
}
