/* General klijenta (nav_v2): kom klijentu i kom mesecu pripada stranica, folder ili fajl.
   Isto pravilo računa MCP (src/lib/os-mcp2/registry.ts: itemMonth); ništa se ne seli u bazi.
   Efektivni mesec, ovim redom (brief 4.2):
     1. ručni month 'YYYY-MM' (Premesti u mesec),
     2. prostor meseca → taj mesec,
     3. prostor kvartala, ciklusa ili projekta → taj period (bez meseca),
     4. inače (General klijenta) → mesec nastanka (createdAt, Europe/Belgrade).
   Podstranica ide sa svojom glavnom stranom. window.SKGeneral */
(function () {
  const YM = /^\d{4}-(0[1-9]|1[0-2])$/;
  const FMT = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Belgrade",
    year: "numeric",
    month: "2-digit",
  });
  const ymOfMs = (ms) => (ms > 0 ? FMT.format(new Date(ms)).slice(0, 7) : "");
  const ymOf = (it) =>
    it && it.year && it.month
      ? it.year + "-" + String(it.month).padStart(2, "0")
      : "";
  const ymNum = (ym) => (ym ? +ym.slice(0, 4) * 12 + +ym.slice(5, 7) - 1 : 0);
  /* portal: folderi i fajlovi u mesecima od decembra 2026 (os.crm_general) */
  const GEN_FROM = 202612;

  function make(S) {
    const itemOf = (id) => (S.items || []).find((i) => i.id === id) || null;
    const noteOf = (id) => (S.notes || []).find((n) => n.id === id) || null;
    function rootOf(n) {
      let q = n,
        g = 0;
      while (q && q.parentId && noteOf(q.parentId) && g++ < 20)
        q = noteOf(q.parentId);
      return q || n;
    }
    /* klijent iz prostora: "k:<id>" ili period klijenta; Private nema klijenta */
    function clientOf(o) {
      const sp = (o && o.spaceId) || "";
      if (!sp) return "";
      if (sp.startsWith("k:")) return sp.slice(2);
      const it = itemOf(sp);
      return it ? it.clientId || "" : "";
    }
    /* {ym} za mesec, {pid} za kvartal, ciklus ili projekat; o = stranica, folder ili fajl */
    function placeOf(o, isNote) {
      const d = isNote ? rootOf(o) : o;
      if (YM.test(d.month || "")) return { ym: d.month };
      const sp = d.spaceId || "";
      if (sp && !sp.startsWith("k:")) {
        const it = itemOf(sp);
        if (it) return it.type === "month" ? { ym: ymOf(it) } : { pid: it.id };
      }
      return { ym: ymOfMs(d.createdAt || d.order || 0) };
    }
    /* klijent vidi u portalu: folder ili fajl u prostoru meseca od 2026-12, nije lično,
       i nije folder u stranici (portal krije foldere u stranicama i sve ispod njih) */
    function clientSees(o) {
      if (!o || o.privateTo) return false;
      const it = o.spaceId && itemOf(o.spaceId);
      if (!it || it.type !== "month" || !it.year) return false;
      if (it.year * 100 + it.month < GEN_FROM) return false;
      let F = o,
        g = 0;
      while (F && g++ < 15) {
        if (F.pageId) return false;
        F = F.folderId
          ? (S.noteFolders || []).find((x) => x.id === F.folderId)
          : null;
      }
      return true;
    }
    return { clientOf, placeOf, clientSees, rootOf };
  }

  window.SKGeneral = { make, YM, ymOf, ymOfMs, ymNum, GEN_FROM };
})();
