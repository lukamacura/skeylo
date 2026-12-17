# Kalendar u MCP-u · primeri poziva

Stvarni pozivi i odgovori iz `tests/kalendar/mcp.spec.mjs`. Lažna baza ima demo podatke iz `tests/kalendar/fake-db.mjs`, a datumi su računati od 17. 12. 2026. Sirove primere ispisuje `MCP_EXAMPLES=putanja.md npx -y tsx --test tests/kalendar/mcp.spec.mjs`.

### calendar_create_event bez dozvole (Mihajlo)

```json
{ "title": "Test" }
```

```json
{
  "error": "forbidden: Mihajlo has not allowed AI writes to the calendar. They can turn on \"AI agent sme da upisuje i menja moj kalendar\" in OS > Kalendar > Podešavanja."
}
```

### calendar_list_events (Mihajlo, dan snimanja)

```json
{ "from": "2026-12-23", "to": "2026-12-23" }
```

```json
{
  "timezone": "Europe/Belgrade",
  "events": [
    {
      "id": "shoot_2026-12-23",
      "kind": "shoot",
      "title": "Snimanje: Infinity Laser",
      "client": "Infinity Laser",
      "start": "2026-12-23T09:30:00+01:00",
      "end": "2026-12-23T16:00:00+01:00",
      "crew": ["mihajlo", "nina"]
    },
    {
      "id": "p1",
      "kind": "personal",
      "owner": "mihajlo",
      "title": "Zubar",
      "start": "2026-12-23T14:00:00+01:00",
      "end": "2026-12-23T15:00:00+01:00",
      "visibility": "busy_only",
      "conflicts": [
        {
          "id": "mihajlo.2026-12-23.p1.2026-12-23",
          "with": "shoot",
          "shoot": "shoot_2026-12-23",
          "client": "Infinity Laser",
          "severity": "hard",
          "status": "open",
          "overlap": "14:00–15:00"
        }
      ]
    }
  ]
}
```

### calendar_list_events (Luka gleda Mihajla)

```json
{ "who": ["mihajlo"], "from": "2026-12-17", "to": "2026-12-25" }
```

```json
{
  "timezone": "Europe/Belgrade",
  "events": [
    {
      "id": "p2",
      "kind": "personal",
      "owner": "mihajlo",
      "title": "Teretana",
      "start": "2026-12-17T19:00:00+01:00",
      "end": "2026-12-17T20:30:00+01:00",
      "location": "Fitpass",
      "recurring": true,
      "instance": "2026-12-17"
    },
    {
      "id": "t1",
      "kind": "meeting",
      "owner": "filip",
      "title": "Planiranje januara",
      "start": "2026-12-18T11:00:00+01:00",
      "end": "2026-12-18T12:00:00+01:00",
      "organizer": "filip",
      "attendees": {
        "filip": "accepted",
        "mihajlo": "needs_action",
        "nina": "needs_action",
        "luka": "needs_action"
      }
    },
    {
      "id": "t2",
      "kind": "task_event",
      "title": "Montaža ILS",
      "allDay": true,
      "date": "2026-12-19",
      "assignees": ["mihajlo"],
      "client": "Infinity Laser"
    },
    {
      "id": "p2",
      "kind": "personal",
      "owner": "mihajlo",
      "title": "Teretana",
      "start": "2026-12-22T19:00:00+01:00",
      "end": "2026-12-22T20:30:00+01:00",
      "location": "Fitpass",
      "recurring": true,
      "instance": "2026-12-22"
    },
    {
      "id": "shoot_2026-12-23",
      "kind": "shoot",
      "title": "Snimanje: Infinity Laser",
      "client": "Infinity Laser",
      "start": "2026-12-23T09:30:00+01:00",
      "end": "2026-12-23T16:00:00+01:00",
      "crew": ["mihajlo", "nina"]
    },
    {
      "id": "p1",
      "kind": "personal",
      "owner": "mihajlo",
      "title": "Zauzet",
      "busy": true,
      "start": "2026-12-23T14:00:00+01:00",
      "end": "2026-12-23T15:00:00+01:00"
    },
    {
      "id": "p2",
      "kind": "personal",
      "owner": "mihajlo",
      "title": "Teretana",
      "start": "2026-12-24T19:00:00+01:00",
      "end": "2026-12-24T20:30:00+01:00",
      "location": "Fitpass",
      "recurring": true,
      "instance": "2026-12-24"
    },
    {
      "id": "shoot_2026-12-25",
      "kind": "shoot",
      "title": "Snimanje: Neto Diskont",
      "client": "Neto Diskont",
      "start": "2026-12-25T11:00:00+01:00",
      "end": "2026-12-25T15:00:00+01:00",
      "crew": ["mihajlo", "nina"],
      "draft": true
    },
    {
      "id": "p7",
      "kind": "personal",
      "owner": "mihajlo",
      "title": "Zauzet",
      "busy": true,
      "start": "2026-12-25T16:00:00+01:00",
      "end": "2026-12-25T21:00:00+01:00",
      "showAs": "tentative"
    }
  ]
}
```

### calendar_create_event dryRun (preko snimanja)

```json
{
  "title": "Kozmetičar",
  "start": "2026-12-23T15:00",
  "end": "2026-12-23T15:30",
  "dryRun": true
}
```

```json
{
  "dryRun": true,
  "event": {
    "id": "TDUahvS0",
    "kind": "personal",
    "owner": "mihajlo",
    "title": "Kozmetičar",
    "start": "2026-12-23T15:00:00+01:00",
    "end": "2026-12-23T15:30:00+01:00",
    "visibility": "busy_only"
  },
  "conflicts": [
    {
      "id": "mihajlo.2026-12-23.TDUahvS00M8WgS2Qw1uI.2026-12-23",
      "who": "mihajlo",
      "with": "shoot",
      "shoot": "shoot_2026-12-23",
      "client": "Infinity Laser",
      "severity": "hard",
      "overlap": "15:00–15:30",
      "shootTime": "09:30–16:00",
      "note": "Snimanje ima prednost."
    }
  ],
  "warning": "Preklapa se sa snimanjem. Snimanje ima prednost."
}
```

### calendar_create_event (preko snimanja)

```json
{
  "title": "Kozmetičar",
  "start": "2026-12-23T15:00",
  "end": "2026-12-23T15:30"
}
```

```json
{
  "event": {
    "id": "bXYoXN7H",
    "kind": "personal",
    "owner": "mihajlo",
    "title": "Kozmetičar",
    "start": "2026-12-23T15:00:00+01:00",
    "end": "2026-12-23T15:30:00+01:00",
    "visibility": "busy_only"
  },
  "conflicts": [
    {
      "id": "mihajlo.2026-12-23.bXYoXN7H73bN8IFGkHPB.2026-12-23",
      "who": "mihajlo",
      "with": "shoot",
      "shoot": "shoot_2026-12-23",
      "client": "Infinity Laser",
      "severity": "hard",
      "overlap": "15:00–15:30",
      "shootTime": "09:30–16:00",
      "note": "Snimanje ima prednost."
    }
  ],
  "warning": "Preklapa se sa snimanjem. Snimanje ima prednost.",
  "undo_token": "uuq2m96180c"
}
```

### calendar_get_event (moja obaveza)

```json
{ "eventId": "bXYoXN7H" }
```

```json
{
  "id": "bXYoXN7H73bN8IFGkHPB",
  "kind": "personal",
  "owner": "mihajlo",
  "title": "Kozmetičar",
  "start": "2026-12-23T15:00:00+01:00",
  "end": "2026-12-23T15:30:00+01:00",
  "visibility": "busy_only",
  "conflicts": [
    {
      "id": "mihajlo.2026-12-23.bXYoXN7H73bN8IFGkHPB.2026-12-23",
      "with": "shoot",
      "shoot": "shoot_2026-12-23",
      "client": "Infinity Laser",
      "severity": "hard",
      "status": "acknowledged",
      "overlap": "15:00–15:30"
    }
  ],
  "timezone": "Europe/Belgrade",
  "version": 1037,
  "source": "skeylo",
  "via": "mcp"
}
```

### calendar_update_event (pomeri posle snimanja)

```json
{
  "eventId": "bXYoXN7H",
  "version": 1037,
  "patch": { "start": "2026-12-23T17:00", "end": "2026-12-23T18:00" }
}
```

```json
{
  "changed": ["bXYoXN7H"],
  "resolvedConflicts": ["mihajlo.2026-12-23.bXYoXN7H73bN8IFGkHPB.2026-12-23"],
  "undo_token": "uq34v7pf2ti",
  "conflicts": []
}
```

### os_undo (izmena iz kalendara)

```json
{ "token": "uxdr35alb84" }
```

```json
{
  "ok": 1,
  "restored": ["event bXYoXN7H"]
}
```

### calendar_update_event nad snimanjem (Nina)

```json
{ "eventId": "shoot_2026-12-23" }
```

```json
{
  "error": "forbidden: Snimanje se menja u rasporedu (os_update on the shoot day), not here."
}
```

### calendar_update_event (samo jedan termin serije)

```json
{
  "eventId": "p2",
  "instanceStart": "2026-12-22",
  "patch": { "start": "2026-12-22T20:00", "end": "2026-12-22T21:00" }
}
```

```json
{
  "changed": ["p2", "cC2n3gur"],
  "created": ["cC2n3gur"],
  "undo_token": "umgfxvrx4f",
  "conflicts": [],
  "resolvedConflicts": []
}
```

### calendar_update_event dryRun (ovaj i sledeći)

```json
{
  "eventId": "p2",
  "instanceStart": "2026-12-29",
  "scope": "this_and_following",
  "patch": { "title": "Teretana (novo)" },
  "dryRun": true
}
```

```json
{
  "dryRun": true,
  "changed": ["p2", "mv5yBQGl"],
  "created": ["mv5yBQGl"],
  "conflicts": [],
  "resolvedConflicts": []
}
```

### calendar_delete_event dryRun (cela serija)

```json
{ "eventId": "y2kjTHH5S35G4WxEvZHa", "scope": "all", "dryRun": true }
```

```json
{
  "dryRun": true,
  "deleted": ["y2kjTHH5"],
  "conflicts": [],
  "resolvedConflicts": []
}
```

### calendar_freebusy (Luka pita za Mihajla i Ninu)

```json
{ "who": ["mihajlo", "nina"], "from": "2026-12-23", "to": "2026-12-23" }
```

```json
{
  "timezone": "Europe/Belgrade",
  "people": {
    "mihajlo": {
      "workingHours": {
        "start": "09:00",
        "end": "18:00",
        "days": [1, 2, 3, 4, 5]
      },
      "busy": [
        {
          "start": "2026-12-23T09:00:00+01:00",
          "end": "2026-12-23T09:30:00+01:00",
          "type": "buffer"
        },
        {
          "start": "2026-12-23T09:30:00+01:00",
          "end": "2026-12-23T16:00:00+01:00",
          "type": "shoot",
          "label": "Snimanje: Infinity Laser"
        },
        {
          "start": "2026-12-23T14:00:00+01:00",
          "end": "2026-12-23T15:00:00+01:00",
          "type": "busy"
        },
        {
          "start": "2026-12-23T16:00:00+01:00",
          "end": "2026-12-23T16:30:00+01:00",
          "type": "buffer"
        },
        {
          "start": "2026-12-23T17:00:00+01:00",
          "end": "2026-12-23T18:00:00+01:00",
          "type": "busy"
        }
      ],
      "summary": "has_shoot"
    },
    "nina": {
      "workingHours": {
        "start": "09:00",
        "end": "18:00",
        "days": [1, 2, 3, 4, 5]
      },
      "busy": [
        {
          "start": "2026-12-23T08:00:00+01:00",
          "end": "2026-12-23T09:45:00+01:00",
          "type": "busy"
        },
        {
          "start": "2026-12-23T09:00:00+01:00",
          "end": "2026-12-23T09:30:00+01:00",
          "type": "buffer"
        },
        {
          "start": "2026-12-23T09:30:00+01:00",
          "end": "2026-12-23T16:00:00+01:00",
          "type": "shoot",
          "label": "Snimanje: Infinity Laser"
        },
        {
          "start": "2026-12-23T16:00:00+01:00",
          "end": "2026-12-23T16:30:00+01:00",
          "type": "buffer"
        }
      ],
      "summary": "has_shoot"
    }
  },
  "allFree": [
    {
      "start": "2026-12-23T16:30:00+01:00",
      "end": "2026-12-23T17:00:00+01:00"
    }
  ]
}
```

### calendar_suggest_time (snimanje 6 h)

```json
{
  "who": ["mihajlo", "filip"],
  "durationMinutes": 360,
  "purpose": "shoot",
  "from": "2026-12-18",
  "to": "2026-12-29",
  "maxResults": 3
}
```

```json
{
  "timezone": "Europe/Belgrade",
  "suggestions": [
    {
      "start": "2026-12-18T12:30:00+01:00",
      "end": "2026-12-18T18:30:00+01:00",
      "score": 100,
      "note": "Svi slobodni."
    },
    {
      "start": "2026-12-19T11:00:00+01:00",
      "end": "2026-12-19T17:00:00+01:00",
      "score": 99,
      "note": "Svi slobodni."
    },
    {
      "start": "2026-12-21T11:00:00+01:00",
      "end": "2026-12-21T17:00:00+01:00",
      "score": 97,
      "note": "Svi slobodni."
    }
  ]
}
```

### calendar_create_event dryRun (sastanak preko snimanja)

```json
{
  "title": "Dogovor oko kampanje",
  "start": "2026-12-23T12:00",
  "end": "2026-12-23T13:00",
  "attendees": ["Mihajlo", "Luka"],
  "dryRun": true
}
```

```json
{
  "dryRun": true,
  "event": {
    "id": "wN3Hogu0",
    "kind": "meeting",
    "owner": "nina",
    "title": "Dogovor oko kampanje",
    "start": "2026-12-23T12:00:00+01:00",
    "end": "2026-12-23T13:00:00+01:00",
    "organizer": "nina",
    "attendees": {
      "nina": "accepted",
      "mihajlo": "needs_action",
      "luka": "needs_action"
    }
  },
  "invites": ["mihajlo", "luka"],
  "conflicts": [
    {
      "id": "mihajlo.2026-12-23.wN3Hogu0yXQsWmHzxCnX.2026-12-23",
      "who": "mihajlo",
      "with": "shoot",
      "shoot": "shoot_2026-12-23",
      "client": "Infinity Laser",
      "severity": "hard",
      "overlap": "12:00–13:00",
      "shootTime": "09:30–16:00",
      "note": "Snimanje ima prednost."
    },
    {
      "id": "nina.2026-12-23.wN3Hogu0yXQsWmHzxCnX.2026-12-23",
      "who": "nina",
      "with": "shoot",
      "shoot": "shoot_2026-12-23",
      "client": "Infinity Laser",
      "severity": "hard",
      "overlap": "12:00–13:00",
      "shootTime": "09:30–16:00",
      "note": "Snimanje ima prednost."
    }
  ],
  "warning": "Preklapa se sa snimanjem. Snimanje ima prednost.",
  "notify": ["mihajlo", "nina"]
}
```

### calendar_respond_to_event (Luka odbija)

```json
{ "eventId": "Kvh10fY4", "response": "declined", "comment": "Kod zubara sam" }
```

```json
{
  "event": "Kvh10fY4",
  "response": "declined",
  "organizer": "nina",
  "undo_token": "uslb29zewqg"
}
```

### calendar_get_event (sastanak)

```json
{ "eventId": "Kvh10fY4" }
```

```json
{
  "id": "Kvh10fY4v12IjlEopVCV",
  "kind": "meeting",
  "owner": "nina",
  "title": "Dogovor oko kampanje",
  "start": "2026-12-20T12:00:00+01:00",
  "end": "2026-12-20T13:00:00+01:00",
  "organizer": "nina",
  "attendees": [
    {
      "who": "nina",
      "response": "accepted"
    },
    {
      "who": "mihajlo",
      "response": "needs_action"
    },
    {
      "who": "luka",
      "response": "declined",
      "comment": "Kod zubara sam"
    }
  ],
  "timezone": "Europe/Belgrade",
  "version": 1061
}
```

### calendar_list_conflicts (Nina, ceo tim)

```json
{ "who": "team", "from": "2026-12-17", "to": "2027-01-16" }
```

```json
{
  "timezone": "Europe/Belgrade",
  "conflicts": [
    {
      "id": "nina.2026-12-23.p4.2026-12-23",
      "with": "shoot",
      "shoot": "shoot_2026-12-23",
      "client": "Infinity Laser",
      "severity": "hard",
      "status": "open",
      "overlap": "09:30–09:45",
      "who": "nina",
      "date": "2026-12-23",
      "shootTime": "09:30–16:00",
      "event": {
        "id": "p4",
        "title": "Frizer",
        "kind": "personal"
      }
    },
    {
      "id": "mihajlo.2026-12-23.p1.2026-12-23",
      "with": "shoot",
      "shoot": "shoot_2026-12-23",
      "client": "Infinity Laser",
      "severity": "hard",
      "status": "open",
      "overlap": "14:00–15:00",
      "who": "mihajlo",
      "date": "2026-12-23",
      "shootTime": "09:30–16:00",
      "event": {
        "id": "p1",
        "title": "Zauzet",
        "kind": "personal"
      }
    },
    {
      "id": "filip.2026-12-27.p5.2026-12-26",
      "with": "shoot",
      "shoot": "shoot_2026-12-27",
      "client": "Neto Diskont",
      "severity": "hard",
      "status": "open",
      "overlap": "09:00–14:00",
      "who": "filip",
      "date": "2026-12-27",
      "shootTime": "09:00–14:00",
      "event": {
        "id": "p5",
        "title": "Odmor",
        "kind": "personal"
      },
      "instance": "2026-12-26"
    }
  ]
}
```

### calendar_acknowledge_conflict (Mihajlo, dismiss)

```json
{ "conflictId": "mihajlo.2026-12-23.p1.2026-12-23", "action": "dismiss" }
```

```json
{
  "ok": 1,
  "id": "mihajlo.2026-12-23.p1.2026-12-23",
  "status": "dismissed"
}
```

### calendar_day_overview (Nina, 3 dana)

```json
{ "date": "2026-12-23", "days": 3 }
```

```json
{
  "timezone": "Europe/Belgrade",
  "shootDay": "08:00–20:00",
  "days": [
    {
      "date": "2026-12-23",
      "shoot": {
        "id": "shoot_2026-12-23",
        "client": "Infinity Laser",
        "time": "09:30–16:00",
        "crew": ["mihajlo", "nina"]
      },
      "people": {
        "mihajlo": {
          "status": "has_shoot",
          "busy": [
            "09:30–16:00 Snimanje: Infinity Laser",
            "14:00–15:00 Zauzet",
            "17:00–18:00 Zauzet"
          ]
        },
        "nina": {
          "status": "has_shoot",
          "busy": [
            "08:00–09:45 Frizer",
            "09:30–16:00 Snimanje: Infinity Laser"
          ],
          "openConflicts": 1
        }
      },
      "bestWindows": ["18:00–20:00"]
    },
    {
      "date": "2026-12-24",
      "people": {
        "mihajlo": {
          "status": "partially_busy",
          "busy": ["19:00–20:30 Teretana"]
        },
        "nina": {
          "status": "free"
        }
      },
      "bestWindows": ["08:00–19:00"]
    },
    {
      "date": "2026-12-25",
      "shoot": {
        "id": "shoot_2026-12-25",
        "client": "Neto Diskont",
        "time": "11:00–15:00",
        "crew": ["mihajlo", "nina"],
        "draft": true
      },
      "people": {
        "mihajlo": {
          "status": "has_shoot",
          "busy": [
            "11:00–15:00 Snimanje: Neto Diskont",
            "16:00–21:00 Zauzet (možda)"
          ]
        },
        "nina": {
          "status": "has_shoot",
          "busy": ["11:00–15:00 Snimanje: Neto Diskont"]
        }
      },
      "bestWindows": ["08:00–10:30"]
    }
  ]
}
```

### calendar_get_event (snimanje)

```json
{ "eventId": "shoot_2026-12-23" }
```

```json
{
  "timezone": "Europe/Belgrade",
  "id": "shoot_2026-12-23",
  "kind": "shoot",
  "title": "Snimanje: Infinity Laser",
  "client": "Infinity Laser",
  "start": "2026-12-23T09:30:00+01:00",
  "end": "2026-12-23T16:00:00+01:00",
  "crew": ["mihajlo", "nina"],
  "scenes": 2,
  "conflicts": [
    {
      "id": "mihajlo.2026-12-23.p1.2026-12-23",
      "with": "shoot",
      "shoot": "shoot_2026-12-23",
      "client": "Infinity Laser",
      "severity": "hard",
      "status": "dismissed",
      "overlap": "14:00–15:00",
      "who": "mihajlo",
      "event": "Zauzet"
    },
    {
      "id": "nina.2026-12-23.p4.2026-12-23",
      "with": "shoot",
      "shoot": "shoot_2026-12-23",
      "client": "Infinity Laser",
      "severity": "hard",
      "status": "open",
      "overlap": "09:30–09:45",
      "who": "nina",
      "event": "Frizer"
    }
  ]
}
```
