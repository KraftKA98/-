-- Откат 20270111340000_gimmi_docs_v162: прежняя редакция «Правил площадки» (19.12.2026) в журнале редакций.
update gimmi_v157_private.doc_revisions
   set revision = '2026-12-19', sha256 = 'f105b58e1030e70f18acae2d37a5426da729d74c833581028aaa64304602f7bf', updated_at = now()
 where doc = 'rules';
