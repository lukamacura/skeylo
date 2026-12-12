// Klijentski CRM: ključ iz prijave (/crm/login, env CRM_PASSWORD_<KLJUČ>) → id klijenta u Skeylo OS-u.
// ILS je u OS-u napravljen sa čitljivim id-jem; Neto je dobio nasumičan, pa mu ključ "neto" daje lepo ime
// za env i mejl naloga (neto.<ime>@crm.skeylo.com). RLS pravila gledaju samo id iz OS-a.
export const CRM_CLIENTS: Record<string, string> = {
  ils: "ils",
  neto: "QYyfu7IsBDDw5UHvHvxE",
};

export const crmClientId = (key: string) => CRM_CLIENTS[key] ?? key;
