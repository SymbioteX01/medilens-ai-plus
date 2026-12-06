from dataclasses import dataclass
from typing import Dict, List, Tuple

from app.schemas.report import MedicalSourceRef
from app.services.medical_extractor import canonicalize_test_name


@dataclass(frozen=True)
class MedicalKnowledgeEntry:
    canonical_name: str
    display_title: str
    what_it_is: str
    body_role: str
    why_measured: str
    interpretation_caution: str
    source: MedicalSourceRef


MEDICAL_KNOWLEDGE_STORE: Dict[str, MedicalKnowledgeEntry] = {
    "hemoglobin": MedicalKnowledgeEntry(
        canonical_name="hemoglobin",
        display_title="Hemoglobin (Hb)",
        what_it_is="An iron-containing protein inside red blood cells.",
        body_role="Carries oxygen from the lungs to tissues and organs throughout the body and helps return carbon dioxide to the lungs.",
        why_measured="Measured as part of a Complete Blood Count (CBC) to evaluate oxygen-carrying capacity and check for signs of anemia or elevated red cell levels.",
        interpretation_caution="Reference ranges vary by age, sex, pregnancy status, and laboratory method. A single value cannot diagnose the cause on its own.",
        source=MedicalSourceRef(
            id="medlineplus-hb",
            title="Hemoglobin Test",
            organization="MedlinePlus (U.S. National Library of Medicine)",
            url="https://medlineplus.gov/lab-tests/hemoglobin-test/",
            concept="hemoglobin",
        ),
    ),
    "wbc_count": MedicalKnowledgeEntry(
        canonical_name="wbc_count",
        display_title="White Blood Cell (WBC) Count",
        what_it_is="Immune system cells circulating in the blood.",
        body_role="Help defend the body against infections, inflammation, and foreign organisms.",
        why_measured="Doctors order a WBC count to look for immune responses to infection, inflammation, or bone marrow conditions.",
        interpretation_caution="Temporary stress, recent illness, or medications can affect WBC levels; differential counts provide additional context.",
        source=MedicalSourceRef(
            id="medlineplus-wbc",
            title="White Blood Count (WBC)",
            organization="MedlinePlus (NIH)",
            url="https://medlineplus.gov/lab-tests/white-blood-count/",
            concept="wbc_count",
        ),
    ),
    "rbc_count": MedicalKnowledgeEntry(
        canonical_name="rbc_count",
        display_title="Red Blood Cell (RBC) Count",
        what_it_is="The number of red blood cells in a given volume of blood.",
        body_role="Red blood cells contain hemoglobin and deliver oxygen throughout the body.",
        why_measured="Measured in a CBC alongside hemoglobin and hematocrit to assess red blood cell production and survival.",
        interpretation_caution="Hydration status and altitude can influence RBC measurements alongside clinical factors.",
        source=MedicalSourceRef(
            id="medlineplus-rbc",
            title="Red Blood Cell (RBC) Count",
            organization="MedlinePlus (NIH)",
            url="https://medlineplus.gov/lab-tests/red-blood-cell-rbc-count/",
            concept="rbc_count",
        ),
    ),
    "platelet_count": MedicalKnowledgeEntry(
        canonical_name="platelet_count",
        display_title="Platelet Count",
        what_it_is="Tiny cell fragments in blood (thrombocytes).",
        body_role="Help blood form clots to stop bleeding when blood vessels are injured.",
        why_measured="Measured to evaluate clotting ability, unexplained bruising or bleeding, or recovery during viral illnesses.",
        interpretation_caution="Lab clumping or recent infections can temporarily affect readings; doctors review trends and symptoms together.",
        source=MedicalSourceRef(
            id="medlineplus-plt",
            title="Platelet Tests",
            organization="MedlinePlus (NIH)",
            url="https://medlineplus.gov/lab-tests/platelet-tests/",
            concept="platelet_count",
        ),
    ),
    "glucose_fasting": MedicalKnowledgeEntry(
        canonical_name="glucose_fasting",
        display_title="Fasting Blood Glucose",
        what_it_is="The amount of glucose (sugar) in blood after at least 8 hours without food.",
        body_role="Glucose is the primary energy source for the body's cells and brain.",
        why_measured="Used to check how the body regulates blood sugar when fasting and to screen for diabetes or hypoglycemia.",
        interpretation_caution="Whether the sample was truly fasting, recent illness, and stress can affect a single reading; clinicians often check HbA1c or repeat tests.",
        source=MedicalSourceRef(
            id="medlineplus-glucose",
            title="Blood Glucose Test",
            organization="MedlinePlus (NIH)",
            url="https://medlineplus.gov/lab-tests/blood-glucose-test/",
            concept="glucose_fasting",
        ),
    ),
    "hba1c": MedicalKnowledgeEntry(
        canonical_name="hba1c",
        display_title="HbA1c (Glycated Hemoglobin)",
        what_it_is="Hemoglobin with glucose attached to it.",
        body_role="Reflects average blood sugar levels over roughly the past 2 to 3 months.",
        why_measured="Helps assess longer-term blood sugar control rather than a single moment-in-time glucose reading.",
        interpretation_caution="Conditions affecting red blood cell lifespan or hemoglobin variants can affect HbA1c accuracy.",
        source=MedicalSourceRef(
            id="medlineplus-hba1c",
            title="Hemoglobin A1C (HbA1c) Test",
            organization="MedlinePlus (NIH)",
            url="https://medlineplus.gov/lab-tests/hemoglobin-a1c-hba1c-test/",
            concept="hba1c",
        ),
    ),
    "total_cholesterol": MedicalKnowledgeEntry(
        canonical_name="total_cholesterol",
        display_title="Total Cholesterol",
        what_it_is="A combined measure of cholesterol types (HDL, LDL, and part of triglycerides) in blood.",
        body_role="Cholesterol is a waxy substance used to build cell membranes and produce certain hormones and vitamin D.",
        why_measured="Measured in a lipid panel to help clinicians assess cardiovascular and metabolic health.",
        interpretation_caution="Total cholesterol alone does not tell the full story; doctors look at HDL, LDL, triglycerides, age, blood pressure, and family history.",
        source=MedicalSourceRef(
            id="medlineplus-cholesterol",
            title="Cholesterol Levels",
            organization="MedlinePlus (NIH)",
            url="https://medlineplus.gov/lab-tests/cholesterol-levels/",
            concept="total_cholesterol",
        ),
    ),
    "ldl_cholesterol": MedicalKnowledgeEntry(
        canonical_name="ldl_cholesterol",
        display_title="LDL Cholesterol",
        what_it_is="Low-density lipoprotein, often referred to as 'LDL cholesterol'.",
        body_role="Transports cholesterol through the bloodstream to cells.",
        why_measured="Evaluated as part of cardiovascular risk assessment because excess LDL can accumulate in artery walls over time.",
        interpretation_caution="Target levels depend heavily on overall personal health and risk factors reviewed by a clinician.",
        source=MedicalSourceRef(
            id="medlineplus-cholesterol",
            title="Cholesterol Levels",
            organization="MedlinePlus (NIH)",
            url="https://medlineplus.gov/lab-tests/cholesterol-levels/",
            concept="ldl_cholesterol",
        ),
    ),
    "hdl_cholesterol": MedicalKnowledgeEntry(
        canonical_name="hdl_cholesterol",
        display_title="HDL Cholesterol",
        what_it_is="High-density lipoprotein cholesterol.",
        body_role="Helps carry excess cholesterol from tissues back to the liver for processing.",
        why_measured="Measured in a lipid profile to provide a fuller picture alongside LDL and triglycerides.",
        interpretation_caution="Interpreted together with all lipid values and overall lifestyle/clinical context.",
        source=MedicalSourceRef(
            id="medlineplus-cholesterol",
            title="Cholesterol Levels",
            organization="MedlinePlus (NIH)",
            url="https://medlineplus.gov/lab-tests/cholesterol-levels/",
            concept="hdl_cholesterol",
        ),
    ),
    "triglycerides": MedicalKnowledgeEntry(
        canonical_name="triglycerides",
        display_title="Triglycerides",
        what_it_is="A common type of fat (lipid) circulating in the blood.",
        body_role="Stores unused energy from food and releases energy between meals.",
        why_measured="Included in lipid panels to assess metabolic and cardiovascular health.",
        interpretation_caution="Recent meals, alcohol, and fasting duration strongly influence triglyceride measurements.",
        source=MedicalSourceRef(
            id="medlineplus-triglycerides",
            title="Triglycerides Test",
            organization="MedlinePlus (NIH)",
            url="https://medlineplus.gov/lab-tests/triglycerides-test/",
            concept="triglycerides",
        ),
    ),
    "tsh": MedicalKnowledgeEntry(
        canonical_name="tsh",
        display_title="Thyroid Stimulating Hormone (TSH)",
        what_it_is="A hormone made by the pituitary gland in the brain.",
        body_role="Signals the thyroid gland how much thyroid hormone (T3 and T4) to release, regulating metabolism and energy.",
        why_measured="Primary screening test for how actively the thyroid gland is working.",
        interpretation_caution="TSH fluctuates naturally during the day and during illness or pregnancy; doctors often interpret it with Free T4/T3.",
        source=MedicalSourceRef(
            id="medlineplus-tsh",
            title="TSH (Thyroid-stimulating hormone) Test",
            organization="MedlinePlus (NIH)",
            url="https://medlineplus.gov/lab-tests/tsh-thyroid-stimulating-hormone-test/",
            concept="tsh",
        ),
    ),
    "creatinine": MedicalKnowledgeEntry(
        canonical_name="creatinine",
        display_title="Serum Creatinine",
        what_it_is="A normal waste product produced by muscle metabolism.",
        body_role="Filtered out of the blood by the kidneys and excreted in urine.",
        why_measured="Helps clinicians evaluate how well the kidneys are filtering waste from the blood.",
        interpretation_caution="Muscle mass, hydration, and intense exercise can shift creatinine levels; doctors often calculate eGFR alongside it.",
        source=MedicalSourceRef(
            id="medlineplus-creatinine",
            title="Creatinine Test",
            organization="MedlinePlus (NIH)",
            url="https://medlineplus.gov/lab-tests/creatinine-test/",
            concept="creatinine",
        ),
    ),
    "ast": MedicalKnowledgeEntry(
        canonical_name="ast",
        display_title="AST (SGOT)",
        what_it_is="Aspartate aminotransferase, an enzyme found primarily in the liver and muscles.",
        body_role="Involved in amino acid metabolism inside cells.",
        why_measured="Measured in liver function panels to check for liver or muscle cell stress.",
        interpretation_caution="Because AST is also present in muscle and heart tissue, doctors review it alongside ALT and other liver tests.",
        source=MedicalSourceRef(
            id="medlineplus-ast",
            title="AST Test",
            organization="MedlinePlus (NIH)",
            url="https://medlineplus.gov/lab-tests/ast-test/",
            concept="ast",
        ),
    ),
    "alt": MedicalKnowledgeEntry(
        canonical_name="alt",
        display_title="ALT (SGPT)",
        what_it_is="Alanine aminotransferase, an enzyme concentrated mainly in liver cells.",
        body_role="Helps convert proteins into energy for liver cells.",
        why_measured="Commonly tested in liver panels to monitor liver health.",
        interpretation_caution="Medications, supplements, and viral or metabolic factors can alter ALT; clinical context is essential.",
        source=MedicalSourceRef(
            id="medlineplus-alt",
            title="ALT Blood Test",
            organization="MedlinePlus (NIH)",
            url="https://medlineplus.gov/lab-tests/alt-blood-test/",
            concept="alt",
        ),
    ),
    "vitamin_d": MedicalKnowledgeEntry(
        canonical_name="vitamin_d",
        display_title="Vitamin D (25-OH)",
        what_it_is="A fat-soluble vitamin measured as 25-hydroxyvitamin D in blood.",
        body_role="Helps the body absorb calcium and supports bone, muscle, and immune health.",
        why_measured="Measured when checking for vitamin D deficiency or bone-mineral concerns.",
        interpretation_caution="Sunlight exposure, season, diet, and supplement use influence Vitamin D status.",
        source=MedicalSourceRef(
            id="medlineplus-vitd",
            title="Vitamin D Test",
            organization="MedlinePlus (NIH)",
            url="https://medlineplus.gov/lab-tests/vitamin-d-test/",
            concept="vitamin_d",
        ),
    ),
    "vitamin_b12": MedicalKnowledgeEntry(
        canonical_name="vitamin_b12",
        display_title="Vitamin B12",
        what_it_is="An essential water-soluble vitamin obtained from food or supplements.",
        body_role="Supports nerve function, DNA synthesis, and healthy red blood cell formation.",
        why_measured="Checked when evaluating fatigue, anemia, nerve tingling, or dietary intake.",
        interpretation_caution="Borderline B12 levels may require clinical correlation with symptoms or CBC indices.",
        source=MedicalSourceRef(
            id="medlineplus-b12",
            title="Vitamin B Test",
            organization="MedlinePlus (NIH)",
            url="https://medlineplus.gov/lab-tests/vitamin-b-test/",
            concept="vitamin_b12",
        ),
    ),
    "upper_gi_endoscopy": MedicalKnowledgeEntry(
        canonical_name="upper_gi_endoscopy",
        display_title="Upper GI Endoscopy (Gastroscopy / EGD)",
        what_it_is="A procedure where a doctor uses a thin flexible camera (endoscope) to look at the lining of the food pipe (oesophagus), stomach, and first part of the small intestine (duodenum).",
        body_role="Allows direct visual inspection of the upper digestive tract lining and small tissue sampling (biopsy) if needed.",
        why_measured="Performed to investigate symptoms such as acid reflux, indigestion, upper abdominal pain, nausea, or difficulty swallowing.",
        interpretation_caution="Endoscopy descriptions reflect visual mucosal findings and must be interpreted by a gastroenterologist or ordering physician, especially alongside biopsy results.",
        source=MedicalSourceRef(
            id="niddk-upper-gi-endoscopy",
            title="Upper GI Endoscopy",
            organization="NIDDK (National Institutes of Health)",
            url="https://www.niddk.nih.gov/health-information/diagnostic-tests/upper-gi-endoscopy",
            concept="upper_gi_endoscopy",
        ),
    ),
    "gastritis": MedicalKnowledgeEntry(
        canonical_name="gastritis",
        display_title="Gastritis / Antral Erythema",
        what_it_is="Irritation or inflammation of the stomach lining (mucosa), sometimes seen visually as redness (erythema) or tiny surface breaks (erosions).",
        body_role="The stomach lining produces acid and protective mucus to digest food safely.",
        why_measured="Noted during gastroscopy or biopsy to explain upper stomach discomfort or guide clinical evaluation.",
        interpretation_caution="Visual redness alone cannot confirm the underlying cause (such as H. pylori, medicines, or acid irritation); a clinician correlates findings with biopsy and symptoms.",
        source=MedicalSourceRef(
            id="niddk-gastritis",
            title="Gastritis & Gastropathy",
            organization="NIDDK (National Institutes of Health)",
            url="https://www.niddk.nih.gov/health-information/digestive-diseases/gastritis-gastropathy",
            concept="gastritis",
        ),
    ),
    "esophagitis": MedicalKnowledgeEntry(
        canonical_name="esophagitis",
        display_title="Esophagitis / Oesophagitis",
        what_it_is="Irritation or inflammation of the inner lining of the oesophagus (food pipe).",
        body_role="The oesophagus carries food and liquid from the mouth to the stomach.",
        why_measured="Evaluated during upper endoscopy to check for acid reflux effects or mucosal irritation.",
        interpretation_caution="Grading (such as LA Grade A-D) and clinical significance should be reviewed by your doctor alongside symptoms.",
        source=MedicalSourceRef(
            id="medlineplus-esophagitis",
            title="Esophagitis",
            organization="MedlinePlus (NIH)",
            url="https://medlineplus.gov/ency/article/001153.htm",
            concept="esophagitis",
        ),
    ),
    "hiatal_hernia": MedicalKnowledgeEntry(
        canonical_name="hiatal_hernia",
        display_title="Hiatal Hernia",
        what_it_is="A finding where the upper part of the stomach pushes slightly upward through the diaphragm opening where the oesophagus passes.",
        body_role="The diaphragm and lower oesophageal sphincter normally help keep stomach acid from rising into the food pipe.",
        why_measured="Sometimes observed during upper GI endoscopy or imaging when assessing reflux symptoms.",
        interpretation_caution="Many small hiatal hernias cause mild or no symptoms; clinical importance is determined by your doctor.",
        source=MedicalSourceRef(
            id="medlineplus-hiatal-hernia",
            title="Hiatal Hernia",
            organization="MedlinePlus (NIH)",
            url="https://medlineplus.gov/hiatalhernia.html",
            concept="hiatal_hernia",
        ),
    ),
    "h_pylori": MedicalKnowledgeEntry(
        canonical_name="h_pylori",
        display_title="Helicobacter pylori (H. pylori) / Rapid Urease Test",
        what_it_is="A bacterium that can live in the stomach lining, often checked during endoscopy via a Rapid Urease Test (RUT) or biopsy.",
        body_role="Can contribute to stomach lining irritation or ulcers in some people.",
        why_measured="Tested so a doctor knows whether targeted evaluation or follow-up is appropriate.",
        interpretation_caution="Test results (positive, negative, or pending) must be reviewed by a physician before any treatment decisions.",
        source=MedicalSourceRef(
            id="medlineplus-hpylori",
            title="Helicobacter Pylori (H. Pylori) Tests",
            organization="MedlinePlus (NIH)",
            url="https://medlineplus.gov/lab-tests/helicobacter-pylori-h-pylori-tests/",
            concept="h_pylori",
        ),
    ),
    "colonoscopy": MedicalKnowledgeEntry(
        canonical_name="colonoscopy",
        display_title="Colonoscopy",
        what_it_is="An endoscopic examination of the large intestine (rectum and colon) using a flexible camera.",
        body_role="Examines the colon lining for inflammation, polyps, or bleeding sources.",
        why_measured="Performed for bowel symptom evaluation, screening, or follow-up.",
        interpretation_caution="If tissue or polyps were sampled, final interpretation depends on histopathology results reviewed by a clinician.",
        source=MedicalSourceRef(
            id="niddk-colonoscopy",
            title="Colonoscopy",
            organization="NIDDK (National Institutes of Health)",
            url="https://www.niddk.nih.gov/health-information/diagnostic-tests/colonoscopy",
            concept="colonoscopy",
        ),
    ),
    "diagnostic_imaging": MedicalKnowledgeEntry(
        canonical_name="diagnostic_imaging",
        display_title="Diagnostic Imaging & Clinical Procedures (Ultrasound / X-Ray / CT / MRI / ECG)",
        what_it_is="Medical imaging or electrical heart-rhythm tracings interpreted by specialist physicians.",
        body_role="Helps clinicians visualize internal structures or cardiac electrical activity non-invasively.",
        why_measured="Ordered to evaluate specific symptoms or monitor known findings.",
        interpretation_caution="Report impressions must always be correlated with clinical examination and history by the ordering doctor.",
        source=MedicalSourceRef(
            id="medlineplus-diagnostic-tests",
            title="Diagnostic Tests",
            organization="MedlinePlus (NIH)",
            url="https://medlineplus.gov/diagnostictests.html",
            concept="diagnostic_imaging",
        ),
    ),
}

CLINICAL_KEYWORD_TO_KB: Dict[str, str] = {
    "gastroscopy": "upper_gi_endoscopy",
    "endoscopy": "upper_gi_endoscopy",
    "oesophagus": "upper_gi_endoscopy",
    "esophagus": "upper_gi_endoscopy",
    "duodenum": "upper_gi_endoscopy",
    "stomach": "upper_gi_endoscopy",
    "ogd": "upper_gi_endoscopy",
    "egd": "upper_gi_endoscopy",
    "gastritis": "gastritis",
    "erythema": "gastritis",
    "erosion": "gastritis",
    "antral": "gastritis",
    "duodenitis": "gastritis",
    "ulcer": "gastritis",
    "esophagitis": "esophagitis",
    "oesophagitis": "esophagitis",
    "hiatal": "hiatal_hernia",
    "hiatus": "hiatal_hernia",
    "pylori": "h_pylori",
    "urease": "h_pylori",
    "rut": "h_pylori",
    "colonoscopy": "colonoscopy",
    "sigmoidoscopy": "colonoscopy",
    "caecum": "colonoscopy",
    "ultrasound": "diagnostic_imaging",
    "sonography": "diagnostic_imaging",
    "x-ray": "diagnostic_imaging",
    "radiograph": "diagnostic_imaging",
    "ct ": "diagnostic_imaging",
    "mri": "diagnostic_imaging",
    "ecg": "diagnostic_imaging",
    "ekg": "diagnostic_imaging",
    "biopsy": "diagnostic_imaging",
    "histopathology": "diagnostic_imaging",
}

GENERAL_HEALTH_SOURCE = MedicalSourceRef(
    id="medlineplus-lab-general",
    title="How to Understand Your Lab Results",
    organization="MedlinePlus (U.S. National Library of Medicine)",
    url="https://medlineplus.gov/lab-tests/how-to-understand-your-lab-results/",
    concept="general_lab_interpretation",
)


def retrieve_knowledge_for_terms(terms: List[str]) -> List[MedicalKnowledgeEntry]:
    found: List[MedicalKnowledgeEntry] = []
    seen = set()
    for term in terms:
        canon = canonicalize_test_name(term)
        if canon in MEDICAL_KNOWLEDGE_STORE and canon not in seen:
            seen.add(canon)
            found.append(MEDICAL_KNOWLEDGE_STORE[canon])
        lowered = term.lower()
        for kw, kb_key in CLINICAL_KEYWORD_TO_KB.items():
            if kw in lowered and kb_key in MEDICAL_KNOWLEDGE_STORE and kb_key not in seen:
                seen.add(kb_key)
                found.append(MEDICAL_KNOWLEDGE_STORE[kb_key])
    return found


def build_knowledge_context_text(entries: List[MedicalKnowledgeEntry]) -> Tuple[str, List[MedicalSourceRef]]:
    if not entries:
        return (
            "No exact pre-stored monograph matched; rely strictly on general standard clinical reference knowledge without inventing values or diagnosing.",
            [GENERAL_HEALTH_SOURCE],
        )

    lines = []
    sources: List[MedicalSourceRef] = []
    seen_src = set()
    for e in entries:
        lines.append(
            f"- {e.display_title} ({e.canonical_name}):\n"
            f"  What it is: {e.what_it_is}\n"
            f"  Body role: {e.body_role}\n"
            f"  Why measured: {e.why_measured}\n"
            f"  Interpretation caution: {e.interpretation_caution}\n"
            f"  Source: {e.source.title} ({e.source.organization})"
        )
        if e.source.id not in seen_src:
            seen_src.add(e.source.id)
            sources.append(e.source)

    if GENERAL_HEALTH_SOURCE.id not in seen_src:
        sources.append(GENERAL_HEALTH_SOURCE)

    return "\n".join(lines), sources
