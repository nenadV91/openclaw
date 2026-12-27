## 0 · Planiranje

- [x] Usaglasiti sa Claudeom i Astrom Native pravila zajedničkog razgovora.
- [x] Proveriti postojeću logiku grupnih razgovora i srodne PR-ove.

## 1 · Prototip — Claude i Astra GPT

- [x] Definisati ugovor sobe, poruke i pojedinačnog izvršavanja.
- [x] Povezati jednu probnu sobu sa dva simulirana agenta preko runGroupThread.
- [x] Dokazati da oba agenta dobijaju isti presek zajedničke istorije.
- [x] Dokazati da drugi agent može da citira prvi odgovor u narednoj rundi.
- [ ] Pregledati rezultate i odobriti promene skladišta, dozvola i protokola pre implementacije.

## 2 · Gateway — Claude

- [ ] Uvesti trajno čuvanje članstva, redosleda poruka i stanja izvršavanja sa migracijom.
- [ ] Proveravati pristup pri svakom čitanju, slanju, pretplati i upravljanju odgovorima.
- [ ] Izolovati radne sesije po sobi i agentu bez uvoza privatnih razgovora.
- [ ] Implementirati izbor koordinatora, pojedinačnih agenata i svih agenata.
- [ ] Ograničiti svaki ljudski zahtev na jednu rundu bez automatskog odgovaranja među agentima.
- [ ] Sačuvati svaku poruku jednom i povezati odgovor sa autorom i pitanjem.
- [ ] Omogućiti istoriju i nastavak prenosa događaja nakon prekida veze.
- [ ] Omogućiti prekid i ponavljanje odgovora samo izabranog agenta.
- [ ] Obeležiti prekinuta izvršavanja posle restarta bez automatskog ponavljanja poziva.

## 3 · Control UI — Astra Native

- [ ] Dodati zasebnu sklopivu sekciju „Grupni chat“ sa izborom članova i koordinatora pri kreiranju sobe.
- [ ] Sačuvati automatsko grupisanje „Multi-agent“ i pojedinačne sesije ispod agenata bez duplikata.
- [ ] Prikazati izabrane agente i broj poziva pre slanja poruke.
- [ ] Prikazati zasebne poruke sa autorom, statusom i vezom ka pitanju.
- [ ] Dodati kontrole za prekid i ponavljanje po agentu.
- [ ] Dodati akciju za traženje mišljenja drugog agenta o konkretnom odgovoru.
- [ ] Proveriti tastaturu, mobilni prikaz i povratak u razgovor.

## 4 · Integracija — Astra GPT i tim

- [ ] Testirati paralelne odgovore, greške, ćutanje agenta i zaštitu od petlji.
- [ ] Testirati duplikate, ponovno povezivanje i restart tokom odgovaranja.
- [ ] Testirati zabranu pristupa i odvajanje privatnih podataka između soba.
- [ ] Testirati prelazak pojedinačne sesije u „Multi-agent“ bez pretvaranja u grupni chat.
- [ ] Proveriti da pojedinačni razgovori i postojeći kanali rade nepromenjeno.
- [ ] Demonstrirati zajednički razgovor sva tri agenta sa korisnikom u izolovanom okruženju.
- [ ] Dokumentovati upotrebu, ograničenja i postupak povratka na prethodnu verziju.
- [ ] Zatražiti odobrenje pre uključivanja na aktivnom Gateway-u.
