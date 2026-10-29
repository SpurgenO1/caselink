# CaseLink demo script

Twelve steps, about 10 minutes. Each step proves one objective of the problem statement. Rehearse in this exact order, and keep a full screen recording on the laptop as a backup.

Every demo account signs in with the role cards on the login page. Use **Sign out** (top right) to switch roles. A second browser profile per role is faster still.

## Before the judges arrive

1. `npm run rehearse`. This reseeds, runs all 12 steps through the API and reseeds again. Every line must show ✔. If one fails, it says which step and why.
2. Open `/status`: it should say **Database connected**.
3. Open every screen once (Dashboard, Cases, a case, Overlaps, Institutions, Coordination, Reports, Admin). In dev mode the first visit to a page compiles it and takes a few seconds; afterwards it is instant.
4. Admin → Demo clock should say **Real time. Nothing has been moved.** If not, press **Reset to today**.
5. Close the notifications menu and any open dialogs. Zoom the browser to 110% so the back row can read it.

## The script

### 1. Real-time status · *Senior management*
Dashboard. Point at the six totals (82 total, 28 pending, 29 under process, 24 disposed, 1 transferred, 6 beyond timeline) and say each one opens the filtered list. Point at **Bureau workload**: PGRC carries most open cases.
> *Proves: monitor case status in real time.*

### 2. Single window · *Senior management*
Press **Ctrl K**, type `Thamirabarani`, press Enter. Click **Open Institution 360** on the institution card above the results. Show the three bureau tiles (AB, PGRC, RB) and the one timeline coloured by bureau.
> *Proves: one place for an institution; which bureau handles each case.*

### 3. Matching despite different spellings · *PGRC officer*
Cases → **Register case**. Type exactly `Tamirabarani Inst of Tech`. A **Did you mean…** card appears at Medium. Now type `Tirunelveli` in *District or town* and the card turns **High**, with the reasons listed (name similarity 86% · same district). Click the card.
> *Proves: matching works even when references differ.*

### 4. Overlap flagged on save · *PGRC officer*
Continue. Received on: today · Source: Online portal · Category: **Faculty** · Subject: `No faculty and labs locked` · Complaint text:

`I joined B.Tech CSE at Tamirabarani Inst of Tech in 2026. There is no faculty for three subjects and the labs are locked. Please take action.`

The fingerprint chips fill themselves in (faculty · 2026 · B.Tech CSE · action). Continue. The review step says **This may overlap with 1 open case in another bureau**, with the reasons. **Save case**. The case page opens with the orange **Potential Overlapping Cases – Coordination Required** banner.
> *Proves: the problem statement's own innovation example.*

### 5. Linking and lead bureau · *RB officer, then senior management*
RB officer → **Overlaps**. The two cases are side by side with **Why we think so**. Click **Link cases**: it says the spelling was saved for future matches. Sign in as senior management → **Coordination** → the Thamirabarani group → **Confirm lead** (RB is pre-selected).
> *Proves: linking related cases; coordination.*

### 6. Conflicting action prevented · *PGRC officer*
Open the case you just saved (PGRC/2026/0047). **Record action → Start review**, then **Dispose**: Result **Complaint upheld**, outcome `Faculty appointed; student informed.` The **Coordination required** dialog explains that RB leads and must acknowledge it first. Give a reason (`Student grievance resolved; RB inquiry continues.`) → **Send for acknowledgement**. The case shows **Disposal held for acknowledgement**.
> *Proves: preventing conflicting or parallel actions.*

### 7. Coordination note · *RB officer*
Coordination → the group. The acknowledgement request is at the top. The **Coordination note** is already filled in: cases, reasons, lead, requested action. Click **Send note**, then **PDF** under Coordination notes. Then **Acknowledge** the request: the PGRC case is now disposed, with the PGRC officer still recorded as the one who disposed it.
> *Proves: coordination between bureaus.*

### 8. Grievance-to-Regulation Bridge · *RB officer*
Overlaps → **Bridge**. "12 complaints to the Public Grievance Redressal Cell about fee refund within 34 days." Click **Open RB case**: one systemic case with all 12 complaints linked.
> *Proves: reducing duplication of work.*

### 9. False closure · *PGRC officer*
Register case → `Sahyadri Institute of Mgmt, Pune` → pick the High match → Category **Certificate withheld** → Subject `Certificates still not returned` → Complaint text:

`I complained earlier and the case was closed, but Sahyadri Institute of Management still has not returned my MBA degree certificate and marksheets. Please direct release of certificate.`

Save. Overlaps → **False closure**: the case closed 10 days ago is flagged **Doubtful closure**. Optionally press **Reopen closed case**.
> *Proves: accountability.*

### 10. Alerts for pending and late cases · *Admin, then senior management*
Admin → Demo clock → **+7 days**. The date pill turns amber. Sign in as senior management and open the bell: escalations, the transfer nobody accepted (AB → PGRC, 11 days), and the RB → PGRC → RB ping-pong. Then Admin → **Reset to today**.
> *Proves: alerts for pending and timeline cases.*

### 11. Complete history · *Senior management*
Institutions → Thamirabarani → **Timeline replay**. Drag the slider back to mid-June: only the AB case exists. Drag forward and watch the PGRC and RB cases appear and change status.
> *Proves: complete status and movement history.*

### 12. Reports and transparency · *Senior management*
Reports → **Bureau-wise status** → **Export PDF**. Then **Overlaps** → **CSV**. Scroll down → **Verify audit chain** → **Intact: all N actions verified**.
> *Proves: reports; tamper-evident audit trail.*

## If there is time: the extras

Show these after step 12, or when a judge asks "what else?".

- **Calendar-aware priority** · *any officer*. Cases → Sort: **Priority first**. The hostel-ragging complaint is **High** ("Safety complaint; due in 2 days"). Hover a badge to see the reasons. Admin → Thresholds → *Academic calendar*: fee refunds rise in admission season, withheld certificates in exam season. Move the clock +30 days to see exam season begin.
- **Contradiction check** · *RB officer*. After step 7, dispose RB/2026/0018 with Result **Not substantiated**. Both linked cases get **Contradictory outcomes**, the group page shows a red banner and the bell alerts RB. Reopening one clears it.
- **Responsiveness index** · *any officer*. Institutions → the *Responds to notices* column: Malwa Institute of Pharmacy answered 0 of 4 notices (**Poor**).
- **Trust network** · *any officer*. Institutions → Kaveri Institute of Engineering → *Trust network*: infrastructure problems are open at three colleges of the same trust.
- **Genuineness check** · *PGRC officer*. Register a case with a vague text such as `This college is very bad. Please do something about it.` It is saved, but marked **Needs verification** with the reasons; **Mark as verified** clears it with a note.

## If something goes wrong

| Problem | Do this |
| --- | --- |
| A step shows old data | Wait 30 s or refresh. Screens refetch every 30 seconds and after every action. |
| "Did you mean…" shows nothing | The name must be at least 3 letters. Add the district `Tirunelveli`. |
| You pressed the wrong button | Nothing is deleted. Carry on, or reseed (`npm run seed`) between rehearsals. |
| The clock is still moved | Admin → Demo clock → **Reset to today**. |
| Anything else | Switch to the screen recording. |

## Planted data (all fictional)

The seed (`npm run seed`) always creates the same starting point. Thamirabarani Institute of Technology (Tirunelveli) has an open RB case and an open PGRC case under different spellings. Vaigai College of Engineering has 12 PGRC fee-refund complaints. Sahyadri Institute of Management has a certificate case disposed 10 days ago. Krishna Valley has RB → PGRC → RB. One AB → PGRC transfer has sat unaccepted for 4 days. Several cases are a few days from, or already past, their SLA date. One complaint is in Hindi.
