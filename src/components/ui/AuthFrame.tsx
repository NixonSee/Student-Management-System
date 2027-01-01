import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import Icon from "./Icon";
import { BrandText, Crest } from "./index";

export default function AuthFrame({ labelledBy, children }: { labelledBy: string; children: ReactNode }) {
  return (
    <main className="auth">
      <section className="auth-form" aria-labelledby={labelledBy}>
        <Link className="brand" href="/login" aria-label="ABC University sign in"><Crest/><BrandText/></Link>
        <div className="inner">{children}</div>
        <p className="hint">ABC University Student Management System</p>
      </section>
      <section className="auth-photo" aria-label="ABC University campus">
        <Image src="/campus.webp" alt="" fill sizes="(max-width: 960px) 100vw, 52vw" loading="eager" fetchPriority="high"/>
        <div className="cap">
          <p>Records, marks and results in one place.</p>
          <ul className="pills">
            <li><Icon name="building" size={16}/>Administrators</li>
            <li><Icon name="book" size={16}/>Lecturers</li>
            <li><Icon name="grad" size={16}/>Students</li>
          </ul>
        </div>
      </section>
    </main>
  );
}
