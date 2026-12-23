# H.A.V.E. — Medicine Retrieval Catalog

**Language:** English
**Market:** Egypt
**Catalog size:** 25 medicine entries
**Purpose:** Retrieve medicine records that are specifically related to a user's symptom description and context.

## Retrieval Policy

This catalog is a retrieval reference only. It does not diagnose, prescribe, determine suitability, or replace professional medical advice.

### Relevance rules

1. Prioritize each medicine's **Primary Related Symptoms** and **Specific Context**.
2. A generic keyword match is not enough to establish relevance.
3. Do not retrieve a medicine as a strong match when its listed use only partially overlaps with the user's symptom.
4. Do not treat different formulations as interchangeable. Gaviscon Liquid and Gaviscon Sachets are separate catalog entries.
5. `Search keywords` are retrieval aids. They must not independently define evaluation ground truth.
6. If no medicine has a specific match, return no relevant medicine rather than forcing a weak match.
7. Do not infer a more specific symptom from broad words such as `pain`, `ache`, `allergy`, `dry`, or `blocked`.
8. Similar active ingredients do not make two products interchangeable. Keep each catalog product as a separate retrieval record.
9. A product's presence in this catalog does not establish that it is clinically suitable for a particular user.

### No-Match Rule

If the user's symptom context does not specifically match any medicine's `Primary Related Symptoms` and `Specific Context`, the retrieval system should be allowed to return no relevant medicine.

A broad keyword overlap must not be used to force a medicine into the result set.

### Safety and system boundaries

- The catalog does not determine whether a medicine is safe or appropriate for a particular user.
- The backend must separately validate age, allergies, medical history, contraindications, interactions, availability, and sale eligibility.
- Urgent symptoms and risk factors must be handled by backend safety rules before medicine retrieval.
- Verify exact product names, formulations, ingredients, registration, and OTC status against the Egyptian Drug Authority (EDA) and the current product leaflet.
- Do not interpret retrieval results as a recommendation to take a medicine.

---

## 1. Panadol Advance 500 mg

- **Active ingredient(s):** Paracetamol
- **Primary use/category:** Analgesic / Antipyretic
- **Symptom categories:** general aching headache, headache with fever, fever, fever body aches
- **Search keywords:** general aching headache, aching headache, headache with fever, fever, measured temperature, elevated body temperature, fever body aches, general body aches with fever

**Primary Related Symptoms:**
- General aching headache.
- Headache accompanied by fever.
- Fever and measured elevated body temperature.
- General body aches associated with fever.

**Specific Context:**
- General aching head discomfort or fever, including headache with fever and body aches with fever.
- The catalog does not classify this product as a specialized vascular combination medicine.

**Not a Specific Match For:**
- Pulsating vascular episodes suited to caffeine and aspirin combinations.
- Tight band-like cranial tightness lacking aching discomfort or pyrexia.
- Multi-symptom upper-respiratory viral syndromes requiring decongestants or expectorants.

---

## 2. Panadol Migraine

- **Active ingredient(s):** Paracetamol, Aspirin, Caffeine
- **Primary use/category:** Migraine analgesic combination
- **Symptom categories:** migraine, migraine-type headache, throbbing headache
- **Search keywords:** migraine, migraine-type headache, throbbing headache, pulsating headache

**Primary Related Symptoms:**
- Migraine-type headache.
- Throbbing or pulsating headache.

**Specific Context:**
- Use the throbbing or migraine-specific context as the distinguishing retrieval signal.
- Do not treat an ordinary non-pulsating head complaint as sufficient evidence of relevance.

**Not a Specific Match For:**
- Non-throbbing everyday dull tension discomfort without migraine features.
- Febrile illness or pyrexia.
- Non-pulsating cranial tightness without migraine characteristics.

---

## 3. Ibuprofen-EVA Pharma 400 mg

- **Active ingredient(s):** Ibuprofen
- **Primary use/category:** Oral NSAID analgesic
- **Symptom categories:** muscle aches, joint aches, lower-back pain, pain after physical activity
- **Search keywords:** aching muscles, muscle aches, joint aches, aching stiff joints, joint pain, lower-back pain, lower back, pain after activity, pain after physical activity, exercise strain, musculoskeletal pain

**Primary Related Symptoms:**
- Aching muscles and muscle aches.
- Joint aches and aching stiff joints.
- Lower-back pain.
- Pain after physical activity and exercise strain.

**Specific Context:**
- Musculoskeletal pain, including aching muscles, aching stiff joints, lower-back pain, and discomfort following physical activity or exercise strain.

**Not a Specific Match For:**
- Cranial or vascular discomfort, febrile illness, or upper-respiratory complaints not listed in this catalog entry.

---

## 4. Ambropro 21 mg Lozenges

- **Active ingredient(s):** Ambroxol Hydrochloride
- **Dosage form:** Lozenge
- **Primary use/category:** Active sore throat lozenge
- **Symptom categories:** acute sore throat, throat pain, pain when swallowing
- **Search keywords:** acute sore throat, sore throat, active sore throat, throat pain, pain when swallowing, painful swallowing

**Primary Related Symptoms:**
- Acute sore throat.
- Active throat pain.
- Pain when swallowing.

**Specific Context:**
- Active throat discomfort and painful swallowing.

**Not a Specific Match For:**
- Routine preventive oral hygiene when no active pharyngeal symptoms are present.

---

## 5. Bradozen 0.5 mg Lozenges

- **Active ingredient(s):** Domiphen Bromide
- **Dosage form:** Lozenge
- **Primary use/category:** Preventive antiseptic lozenge
- **Symptom categories:** throat care, preventive oral hygiene, prophylaxis
- **Search keywords:** throat care, preventive throat care, preventive oral hygiene, antiseptic lozenge, prophylaxis

**Primary Related Symptoms:**
- Preventive throat care.
- Prophylactic oral and pharyngeal hygiene before symptoms begin.

**Specific Context:**
- This entry is associated strictly with preventive throat care and prophylactic oral hygiene.
- Do not classify it as a match for active pharyngeal discomfort or dysphagia.

**Not a Specific Match For:**
- Established active pharyngeal irritation, acute discomfort, or symptomatic dysphagia.
- Ongoing symptomatic complaints rather than prophylaxis.

---

## 6. Voltaren Emulgel

- **Active ingredient(s):** Diclofenac Diethylamine
- **Dosage form:** Emulgel
- **Primary use/category:** Topical NSAID gel
- **Symptom categories:** localized lower-back pain, localized muscle pain, muscle strain, sports-related muscle pain, sprains
- **Search keywords:** localized lower-back pain, lower-back pain, lower back, aching muscles, localized muscle pain, muscle strain, exercise strain, sports-related muscle pain, pain after activity, sprains

**Primary Related Symptoms:**
- Localized lower-back pain.
- Localized muscle pain and aching muscles.
- Muscle strain after physical activity.
- Sports-related muscle pain and sprains.

**Specific Context:**
- Topical diclofenac emulgel focused on localized lower-back pain associated with muscular discomfort, muscle strain after physical activity, sports injuries, and sprains.
- Distinct formulation from diclofenac medicated plaster.

**Not a Specific Match For:**
- Primary retrieval for localized articular stiffness or periarticular swelling better distinguished by dedicated topical plaster or ketoprofen gel entries (verify full local leaflet scope before clinical use).
- Widespread systemic discomfort lacking a localized muscular or lumbar focus.

---

## 7. Libradiclan Medicated Plaster

- **Active ingredient(s):** Diclofenac Sodium
- **Dosage form:** Medicated plaster
- **Primary use/category:** Topical NSAID plaster
- **Symptom categories:** localized joint pain, joint aches, localized muscle pain
- **Search keywords:** localized joint pain, localized joint discomfort, joint aches, aching stiff joints, joint pain plaster, localized muscle pain, medicated plaster

**Primary Related Symptoms:**
- Localized joint pain and localized joint discomfort.
- Joint aches and aching stiff joints.
- Localized muscle pain.

**Specific Context:**
- Targeted medicated plaster applied directly over a localized affected joint or focal area of musculoskeletal discomfort.
- Distinct plaster formulation separate from topical gels and oral capsules.

**Not a Specific Match For:**
- Diffuse lumbar discomfort or post-workout muscular soreness lacking a focal site suited to a plaster.

---

## 8. Stopadol Cold & Flu

- **Active ingredient(s):** Paracetamol, Guaifenesin, Phenylephrine
- **Primary use/category:** Cold and flu combination
- **Symptom categories:** fever with cold symptoms, body aches with cold symptoms, nasal congestion with mucus
- **Search keywords:** cold and flu, fever with cold symptoms, cold symptoms, flu symptoms, body aches with cold symptoms, nasal congestion with mucus

**Primary Related Symptoms:**
- Fever with cold symptoms.
- Body aches with cold symptoms.
- Nasal congestion with mucus.

**Specific Context:**
- Multi-symptom cold and flu presentations combining fever or body aches with accompanying cold symptoms and mucus.
- Requires concurrent cold or flu symptoms.

**Not a Specific Match For:**
- Standalone pyrexia lacking upper-respiratory viral symptoms.
- Isolated myalgia or single-symptom nasal obstruction without systemic viral illness.

---

## 9. Otrivin 0.1%

- **Active ingredient(s):** Xylometazoline
- **Primary use/category:** Nasal decongestant
- **Symptom categories:** blocked nose, nasal congestion, stuffy nose
- **Search keywords:** blocked nose, nasal congestion, stuffy nose, stuffy nose during cold, nasal blockage

**Primary Related Symptoms:**
- Blocked nose and nasal blockage.
- Nasal congestion.
- Stuffy nose, including stuffy nose during cold.

**Specific Context:**
- Nasal blockage or stuffiness as the main complaint, including standalone blocked nose or cold-related stuffy nose.
- Blocked nose alone is sufficient for symptom-retrieval relevance.

**Not a Specific Match For:**
- Routine moisturizing rinse care without obstruction.
- Multi-symptom systemic febrile illness requiring oral combination products.

---

## 10. Otrivin Baby Saline

- **Active ingredient(s):** Sodium Chloride
- **Primary use/category:** Saline nasal product
- **Symptom categories:** nasal mucus, nasal dryness, runny blocked nose
- **Search keywords:** saline nasal care, nasal mucus, nasal dryness, runny nose, runny blocked nose, runny and congested nose

**Primary Related Symptoms:**
- Nasal mucus and saline cleansing.
- Nasal dryness.
- Runny nose occurring together with nasal congestion (`runny blocked nose`).

**Specific Context:**
- Saline nasal care for mucus, dryness, or a combined runny and blocked nose.
- Distinct non-medicated sodium chloride saline product separate from xylometazoline decongestants.
- Note: Product naming specifies pediatric/baby saline; backend must validate age eligibility before any adult use.

**Not a Specific Match For:**
- Isolated nasal obstruction occurring without mucus, dryness, or watery discharge.

---

## 11. Sinupret Coated Tablets

- **Active ingredient(s):** Multi-herbal combination
- **Dosage form:** Coated tablets
- **Primary use/category:** Herbal sinus product
- **Symptom categories:** sinus symptoms, sinus congestion, paranasal sinus inflammation
- **Search keywords:** sinus symptoms, sinus congestion, paranasal sinus inflammation, herbal sinus product

**Primary Related Symptoms:**
- Sinus symptoms.
- Sinus congestion.
- Paranasal sinus inflammation.

**Specific Context:**
- The query should indicate paranasal sinus symptoms or sinus congestion.

**Not a Specific Match For:**
- Uncomplicated nasal obstruction or ordinary upper-respiratory stuffiness lacking paranasal sinus features.

---

## 12. Maalox Stomach Pain

- **Active ingredient(s):** Aluminum Hydroxide, Magnesium Hydroxide
- **Primary use/category:** Antacid
- **Symptom categories:** occasional heartburn, acidity, acid indigestion, stomach burning
- **Search keywords:** occasional heartburn, occasionally burning heartburn, burning heartburn, acidity, acid indigestion, stomach burning, antacid

**Primary Related Symptoms:**
- Occasional burning heartburn.
- Acidity and acid indigestion.
- Stomach burning.

**Specific Context:**
- Occasional or intermittent burning heartburn and acid-related stomach discomfort.

**Not a Specific Match For:**
- Persistent, recurrent, or chronic daily acid patterns requiring long-term suppression.
- Regurgitation-dominant or positional postprandial complaints suited to alginate barrier products.

---

## 13. Gaviscon Double Action Liquid

- **Active ingredient(s):** Sodium Alginate, Sodium Hydrogen Carbonate, Calcium Carbonate
- **Dosage form:** Liquid
- **Primary use/category:** Alginate / Antacid liquid
- **Symptom categories:** acid reflux, heartburn with sour taste, reflux after meals, reflux when lying down
- **Search keywords:** acid reflux, heartburn with sour taste, burning sour taste, sour taste, reflux after meals, heartburn after meals, after meals lying down, reflux when lying down, lying down at night, liquid alginate

**Primary Related Symptoms:**
- Acid reflux and regurgitation.
- Burning heartburn with sour taste.
- Reflux and heartburn after meals.
- Reflux symptoms when lying down, including at night.

**Specific Context:**
- Sour taste associated with acid reflux, post-meal heartburn, and reflux when lying down (including reclining at night).
- This is the liquid formulation; keep it separate from Gaviscon Double Action Sachets as a distinct catalog record.

**Not a Specific Match For:**
- Isolated, infrequent simple indigestion lacking regurgitation or positional triggers.
- Long-term daily proton-pump acid suppression.

---

## 14. Omez 20 mg

- **Active ingredient(s):** Omeprazole
- **Primary use/category:** Proton pump inhibitor
- **Symptom categories:** recurrent heartburn, frequent acid reflux, frequent stomach burning
- **Search keywords:** recurrent heartburn, heartburn most days, frequent heartburn, frequent acid reflux, frequent stomach burning, burning heartburn most days, proton pump inhibitor

**Primary Related Symptoms:**
- Recurrent heartburn occurring on most days.
- Frequent acid reflux.
- Frequent stomach burning.

**Specific Context:**
- Recurrent or frequent heartburn occurring most days is the distinguishing retrieval signal.

**Not a Specific Match For:**
- A single isolated or infrequent episode of simple acidity.
- Acute postprandial positional discomfort lacking a recurring daily frequency pattern.

---

## 15. Claritine 10 mg

- **Active ingredient(s):** Loratadine
- **Primary use/category:** Antihistamine
- **Symptom categories:** allergic rhinitis, sneezing, itchy nose, runny nose, itchy watery eyes
- **Search keywords:** allergy, allergic rhinitis, allergic sneezing, sneezing itchy nose, sneezing, itchy nose, runny nose, itchy watery eyes, itchy eyes, watery eyes

**Primary Related Symptoms:**
- Sneezing.
- Itchy nose and runny nose.
- Itchy or watery eyes associated with allergy.

**Specific Context:**
- Allergic rhinitis symptoms, especially sneezing and itchy nose, as well as allergic itchy or watery eyes.

**Not a Specific Match For:**
- Cutaneous urticarial welts or dermal hive-like eruptions.
- Prominent nasal obstruction requiring an added decongestant.

---

## 16. Zyrtec 10 mg

- **Active ingredient(s):** Cetirizine
- **Primary use/category:** Antihistamine
- **Symptom categories:** itchy watery eyes, raised itchy patches, allergic skin reactions
- **Search keywords:** allergy, itchy watery eyes, itchy eyes, watery eyes, raised itchy patches, itchy skin patches

**Primary Related Symptoms:**
- Itchy or watery eyes associated with allergy.
- Raised itchy patches on the skin.

**Specific Context:**
- Raised itchy skin patches and allergic itchy or watery eyes.

**Not a Specific Match For:**
- Predominantly nasal histamine complaints without ocular or cutaneous involvement.
- Non-allergic dermal dryness or flaking.

---

## 17. Allerfen 120 mg

- **Active ingredient(s):** Fexofenadine
- **Primary use/category:** Antihistamine
- **Symptom categories:** seasonal allergic rhinitis, sneezing, itchy nose, runny nose
- **Search keywords:** allergy, seasonal allergy, allergic rhinitis, sneezing, itchy nose, runny nose, nasal allergy

**Primary Related Symptoms:**
- Seasonal allergic rhinitis.
- Sneezing.
- Itchy nose and runny nose.

**Specific Context:**
- Seasonal nasal allergy symptoms centered on sneezing and itchy or runny nose.

**Not a Specific Match For:**
- Isolated ocular complaints or dermal hive-like eruptions without nasal rhinitis symptoms.
- Pronounced nasal obstruction requiring a combination decongestant.

---

## 18. Dexpanthenol Topical Cream

- **Active ingredient(s):** Dexpanthenol
- **Dosage form:** Topical cream
- **Primary use/category:** Topical soothing skin care
- **Symptom categories:** mild irritation, dry intact skin, soothing skin care
- **Search keywords:** mild irritation, mild skin irritation, mild irritation dry intact skin, intact skin, irritated intact skin, soothing topical care

**Primary Related Symptoms:**
- Mild irritation on dry, intact skin.
- Mildly irritated intact skin needing gentle soothing care.

**Specific Context:**
- Requires explicit mild irritation on intact skin as the primary distinguishing signal.
- Uncomplicated xerosis without irritation is not a specific match.

**Not a Specific Match For:**
- Uncomplicated xerosis, scaling, or coarse texture when cutaneous irritation is absent.
- Broken, open, or infected lesions (requires clinical assessment).

---

## 19. White Soft Paraffin Ointment

- **Active ingredient(s):** Petrolatum
- **Dosage form:** Ointment
- **Primary use/category:** Skin emollient
- **Symptom categories:** dry skin, flaky skin, rough skin, very dry skin
- **Search keywords:** dry skin, dry flaky skin, flaky skin, rough dry skin, rough skin, very dry skin, skin emollient

**Primary Related Symptoms:**
- Dry skin and very dry skin.
- Flaky skin.
- Rough skin.

**Specific Context:**
- Occlusive ointment emollient for uncomplicated dry, flaky, or rough skin.
- Distinct petrolatum ointment formulation separate from urea cream.

**Not a Specific Match For:**
- Cutaneous complaints where active soothing of dermal sensitivity or redness is the primary need.

---

## 20. Paragesic 500 mg

- **Active ingredient(s):** Paracetamol
- **Primary use/category:** Antipyretic / Mild analgesic
- **Symptom categories:** fever, measured temperature, mild painful conditions
- **Search keywords:** fever, measured temperature, elevated temperature, antipyretic, mild painful conditions

**Primary Related Symptoms:**
- Fever and measured elevated temperature.
- Mild painful conditions.

**Specific Context:**
- Standalone fever with measured elevated temperature or uncomplicated mild discomfort without specialized symptom combinations.

**Not a Specific Match For:**
- Specialized vascular cranial syndromes or localized orthopedic discomfort.
- Multi-symptom viral respiratory syndromes requiring combination decongestants or expectorants.
- Febrile myalgia or combined cranial-febrile presentations better matched to dedicated entries.

---

## 21. Gaviscon Double Action Sachets

- **Active ingredient(s):** Sodium Alginate, Sodium Hydrogen Carbonate, Calcium Carbonate
- **Dosage form:** Sachets
- **Primary use/category:** Alginate / Antacid sachets
- **Symptom categories:** heartburn after meals, acid reflux, reflux when lying down
- **Search keywords:** heartburn after meals, reflux after meals, after meals lying down, reflux when lying down, lying down at night, acid reflux sachets, heartburn sachets, portable sachets

**Primary Related Symptoms:**
- Heartburn and acid reflux after meals.
- Reflux symptoms when lying down, including reclining at night.

**Specific Context:**
- Post-meal heartburn and positional reflux when lying down in single-dose sachets.
- This is the sachet formulation; keep it separate from Gaviscon Double Action Liquid as a distinct catalog record.

**Not a Specific Match For:**
- Isolated, infrequent simple indigestion lacking postprandial or positional triggers.
- Chronic daily acid suppression or regurgitation with prominent oral acidity (covered by distinct entries).

---

## 22. Strepsils Original Lozenges

- **Active ingredient(s):** 2,4-Dichlorobenzyl Alcohol, Amylmetacresol
- **Dosage form:** Lozenge
- **Primary use/category:** Active sore throat lozenge
- **Symptom categories:** sore throat, acute throat pain, throat discomfort, pain when swallowing
- **Search keywords:** sore throat, active sore throat, acute throat pain, throat pain, throat discomfort, pain when swallowing

**Primary Related Symptoms:**
- Active sore throat.
- Acute throat pain and throat discomfort.
- Pain when swallowing.

**Specific Context:**
- Active sore throat, acute throat pain, and symptomatic throat discomfort.

**Not a Specific Match For:**
- Preventive routine care in the absence of active pharyngeal symptoms.

---

## 23. Fastum 2.5% Gel

- **Active ingredient(s):** Ketoprofen
- **Dosage form:** Gel
- **Primary use/category:** Topical NSAID gel
- **Symptom categories:** localized muscle pain, sports-related pain, sprains, localized joint pain
- **Search keywords:** localized muscle pain, sports-related pain, pain after activity, exercise strain, sprains, localized joint pain, localized joint discomfort, joint aches, aching stiff joints

**Primary Related Symptoms:**
- Localized muscle pain after physical activity or exercise.
- Sports-related pain and sprains.
- Localized joint pain and localized joint discomfort.

**Specific Context:**
- Topical ketoprofen gel for localized musculoskeletal pain following physical activity, exercise strain, sports injuries, or localized joint discomfort.
- Distinct active ingredient (ketoprofen) separate from diclofenac topical entries.

**Not a Specific Match For:**
- Non-specific lumbar complaints lacking an activity-strain or localized articular context.
- Widespread systemic discomfort without a focal site.

---

## 24. Adcocare 10% Cream

- **Active ingredient(s):** Urea 10%
- **Dosage form:** Cream
- **Primary use/category:** Skin emollient / Keratolytic
- **Symptom categories:** dry skin, rough skin, flaky skin
- **Search keywords:** dry skin, rough dry skin, rough skin, dry flaky skin, flaky skin, urea cream, keratolytic emollient

**Primary Related Symptoms:**
- Dry skin.
- Rough skin.
- Flaky skin.

**Specific Context:**
- Urea 10% keratolytic cream formulation for dry, rough, and flaky skin.
- Distinct cream formulation separate from plain petrolatum ointment.

**Not a Specific Match For:**
- Cutaneous complaints centered primarily on soothing dermal sensitivity rather than dryness, flaking, or roughness.

---

## 25. Telfast Decongestant 60/120 mg

- **Active ingredient(s):** Fexofenadine 60 mg, Pseudoephedrine 120 mg
- **Primary use/category:** Antihistamine / Decongestant combination
- **Symptom categories:** allergic nasal congestion, allergy with nasal congestion, sneezing with congestion
- **Search keywords:** allergy with nasal congestion, allergic nasal congestion, sneezing with congestion, antihistamine decongestant combination

**Primary Related Symptoms:**
- Allergic nasal congestion (allergy symptoms occurring together with nasal congestion).
- Sneezing combined with nasal congestion.

**Specific Context:**
- Dual-action antihistamine and decongestant combination requiring both allergy symptoms and nasal congestion together.

**Not a Specific Match For:**
- Isolated nasal obstruction without concurrent allergic triggers.
- Non-allergic viral upper-respiratory congestion.
- Uncomplicated rhinitis or ocular/cutaneous histamine reactions without concurrent nasal obstruction.