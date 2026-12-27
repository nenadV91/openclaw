# Zajednički razgovor u OpenClaw Control UI-ju

Predlog prve verzije · [Kontrolna lista](SHARED-CHAT-TODO.md) · osnova: 27a4c6da6

## Šta korisnik dobija

Jedan razgovor u bočnoj traci, sa čovekom i više nezavisnih agenata. Svaki odgovor je zasebna poruka svog autora, bez posredničkog prepričavanja. Soba nije Git repozitorijum ni grupa postojećih razgovora. Prva verzija ne uvodi projektnu memoriju, uvoz privatnih razgovora, spoljne servise ni autonomnu debatu.

1. Izaberi „Novi grupni razgovor“, članove i jednog koordinatora. U prvoj verziji članstvo je fiksno; za drugi sastav otvori novu sobu.
2. Bez oznake odgovara samo koordinator. Izbor iz menija ili oznaka imena menja primaoce samo za tu poruku. Oznaka @svi uključuje i koordinatora. Prikaži imena i broj pokretanja pre slanja; nepoznatu ili dvosmislenu oznaku traži da korisnik razreši.
3. Izbor određuje ko odgovara, ne ko može da pročita poruku. Sadržaj je dostupan članovima sobe. Privatne poruke ostaju u zasebnim razgovorima.
4. Uz odgovor izaberi „Pitaj drugog agenta“. Novi zahtev uključuje referencu na original. Prikaži „Uključeno u zahtev“ tek kad Gateway potvrdi uključivanje teksta, nikada „Viđeno“ na osnovu prihvatanja zahteva.

## Sidebar: dodatna kategorija, bez premeštanja sesija

- **Grupni chat** je zasebna sklopiva sekcija iznad postojeće liste, sa sopstvenim dugmetom + za eksplicitno kreiranje sobe i izbor članova. Samo kreirane sobe imaju roomId.
- **Multi-agent** zadržava postojeću automatsku klasifikaciju, uključujući prethodno pojedinačne sesije. Takva sesija ne postaje soba.
- **Pojedinačne sesije** ostaju ispod agenta sa postojećom akcijom za novu sesiju. Ne uvoditi grupni izbor primalaca u taj prikaz.
- Provera: uporediti prikaz istog skupa sesija pre i posle dodavanja sobe, uključujući pretragu, pinovanje, sklapanje i ponovno učitavanje. Ne prikazivati interne radne sesije sobe kao nove razgovore.

## Šta postoji, a šta nedostaje

- [Broadcast groups](docs/channels/broadcast-groups.md#limitations) izričito navodi da Control UI nema timsku sesiju. [runGroupThread](src/auto-reply/group-thread.ts) već ima paralelno pokretanje i ograničenja rundi, ali ne obezbeđuje trajnu zajedničku istoriju sobe.
- [Identitet učesnika](packages/gateway-protocol/src/schema/session-participant.ts) razlikuje profil i agenta. Sam identitet nije dozvola pristupa. [ClickClack](extensions/clickclack/src/discussions/service-open.ts) je integracija kanala, ne obavezna zavisnost lokalnog razgovora.
- [PR 23665](https://github.com/openclaw/openclaw/pull/23665) i [PR 54261](https://github.com/openclaw/openclaw/pull/54261) su zatvoreni bez spajanja. Koristiti ih kao reference za izbor govornika i deljenje transkripta.
- Isporuka preko sessions_send može dopuniti aktivan zahtev bez zasebne poruke u UI-ju. Ne graditi istoriju spajanjem privatnih sesija niti tumačiti prihvatanje kao objavu.

## Predlog za proveru prototipom

**Claude — izvršavanje.** U izolovanom testu pozvati postojeći mehanizam sa dva lažna agenta, paralelno, maxRounds = 1 i najviše jednim pokretanjem po izabranom agentu. Proveriti da li izbor i pojedinačno otkazivanje mogu kroz adapter. Ako ne mogu, izdvojiti zajednički deo izvršavanja umesto kopiranja petlje ili menjanja pravila drugih kanala.

**Astra GPT — ugovor i integracija.** Pre trajnih promena pregledati dokaz prototipa, dozvole, migraciju, zadržavanje podataka i povratak na staru verziju. Prvo proveriti postojeće Gateway metode za istoriju i događaje; dodati samo nedostajuće operacije.

- Soba: roomId, vlasnik, članovi, koordinator. Gateway proverava identitet iz prijave, članstvo i pravo pozivanja svakog agenta; tekst i ime iz klijenta nisu dokaz identiteta.
- Poruka: messageId, roomId, rastući seq, autor, tekst, replyTo. Jedinstven ključ zahteva po sobi i pošiljaocu sprečava dupli upis. Zajednička istorija sadrži samo namerne objave i konačne odgovore, ne alate, skrivene instrukcije ili privatne transkripte.
- Runda: sačuvati izbor agenata i cutoffSeq pri upisu pitanja. Svima proslediti isti ograničeni prozor javnih poruka zaključno sa pitanjem. Referencirani odgovor uključiti eksplicitno ili prijaviti da nije dostupan. Ne učitavati istoriju iz druge sobe. Sesije razdvojiti po paru soba–agent, bez ponovnog ubacivanja istih poruka.
- Samo potvrđena ljudska poruka pokreće rundu. Odgovori u istoj rundi ne utiču jedni na druge. Dok runda traje, dozvoliti pisanje nacrta, ali ne i novo slanje. Dodatna rasprava je nov ljudski zahtev.
- Izvršavanje: ključ pitanje–agent–pokušaj, stanje čeka/radi/objavljeno/bez odgovora/greška/otkazano/prekinuto. Upis konačnog odgovora i završetak pokušaja su atomski. Odbaciti kasne rezultate otkazanog pokušaja. Posle restarta ne pokretati model ponovo bez korisnika.

**Astra Native — interfejs.** Raditi sa simuliranim događajima čim ugovor bude dogovoren. Prikazati po jednu karticu po agentu sa imenom, stanjem i kontrolama Stop i Ponovi. Ponoviti samo neuspešni pokušaj sa istim presekom. Po povratku učitati događaje posle poslednjeg potvrđenog seq, ukloniti duplikate po ID-ju i obnoviti kartice iz sačuvanog stanja.

## Kada je prva verzija spremna

1. Čovek traži da agent A predloži jedinstvenu probnu oznaku. Agent B nije pokrenut. Potom B preko „Pitaj drugog agenta“ tačno citira oznaku bez ručnog kopiranja.
2. U sobi sa tri agenta @svi daje jedno pitanje i tri odvojena ishoda. Agent koji u odgovoru napiše @svi ne pokreće novu rundu.
3. Zaustavljanje jednog agenta ne prekida druge. Prekid veze, osvežavanje i ponovljeno slanje istog zahteva ne umnožavaju poruke. Restart ne izaziva nove pozive.
4. Nečlan ne može da učita istoriju niti da prati događaje. Probna oznaka iz privatnog razgovora nije u zahtevima sobe. Postojeći direktni razgovori rade kao ranije.
5. Tim demonstrira tok u izolovanom okruženju pre odluke o aktiviranju. Povratak mora očuvati stare sesije i ne sme obrisati istoriju sobe.

## Faza 1 · rezultat prototipa

[Izolovani test](src/auto-reply/group-thread-room.test.ts) koristi stvarni runGroupThread i simulirane odgovore. Provera: OPENCLAW_VITEST_RUNTIME=node pnpm test src/auto-reply/group-thread-room.test.ts --maxWorkers=1 (3/3).

Jedna soba u memoriji daje isti zamrznuti presek oboma. Sledeći primalac može da citira prethodni odgovor. Prazan i nepoznat izbor se odbijaju, duplikati uklanjaju. Za izvršavanje se prosleđuje samo provereni izbor, bez ponovnog čitanja oznaka iz teksta. Test ne potvrđuje isporuku pravim modelima, trajnost ili dozvole.

Sledeća odluka: pregledati skladištenje, životni vek sobe i proveru prava pre izmene Gateway ugovora. Za sidebar sačuvati postojeće pravilo u ui/src/components/sidebar-projection-memo.ts i ne zaključivati članstvo u sobi na osnovu participants.

## Radna implementacija u izdvojenoj grani

Pristup je ograničen na prijavljenog vlasnika Gateway-a sa operator.admin. Sintetički pozivi i drugi profili nemaju pristup. U bočnoj traci izabrati + pored grupnih razgovora, imenovati sobu, odabrati 2–8 agenata i koordinatora. Izbor primaoca menja ko odgovara, ne vidljivost. Za sve koristiti @svi; za pojedinca koristiti jedinstveni ID. Svaki izabrani agent predstavlja zaseban poziv. Model može imati sopstvenu kvotu ili naplatu.

Gateway koristi groupChat.list/create/send/stop/retry. Odgovori su izolovane tekstualne generacije bez alata i uvoza privatnih sesija, ne pun radni kontekst direktnog razgovora. Prethodne poruke se prosleđuju kao ograničena istorija; uz citat se čuva veza do originala. Ne unositi tajne. Odgovori nisu token-stream: klijent osvežava snimak sobe dok traje runda. Po ponovnom povezivanju učitava se lista iznova. Posle prekida servera nedovršeni odgovori ne pokreću se sami.

Postojeće worker skladište zadržava verzionisani zapis po sobi (core:group-chat/rooms, format 1). Nema nove SQL tabele ni migracije postojećih sesija. Granice prve verzije: 40 soba, 6000 znakova po pitanju i ograničena veličina snimka; ne brišemo istoriju automatski. Promena članstva i brisanje nisu deo ove verzije.

Pre aktivacije proveriti na izolovanom nalogu i novom stanju, bez pristupa privatnim podacima ili deljenja aktivnog porta. Proveriti tok: nova soba → pitanje svima → pojedinačni citat → stop → ponovi → ponovno otvaranje. Proveriti i direktan razgovor i Multi-agent. Za povratak zaustaviti samo probnu instancu i koristiti prethodnu verziju klijenta i servera zajedno; ne brisati zapise. Aktivni Gateway se ne menja bez dodatne saglasnosti.

## Granice provere

Provereni su simulirani odgovori, autorizacija vlasnika, ponovno otvaranje izolovane SQLite baze, odvojeni prikaz soba, postojeći Multi-agent red, prebacivanje veze i Chromium prikaz tri probna autora sa unosom na mobilnoj širini. To nije demonstracija tri povezana modela. Dinamički prelazak pojedinačne sesije u Multi-agent bez dupliranja sobe potvrđen je u Chromium-u. Pre aktivacije ostaje demonstracija sa stvarnim agentima. Prijava, puna izgradnja distribucije i instalacija nisu potvrđene.
