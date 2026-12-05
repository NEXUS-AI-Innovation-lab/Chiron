from sqlalchemy import (
    Column, Integer, String, ForeignKey, DateTime, Text, Float, JSON, UniqueConstraint, Boolean, false
)
from sqlalchemy.orm import relationship
from database import Base
from datetime import datetime

class Patient(Base):
    __tablename__ = "patients"
    id = Column(Integer, primary_key=True, index=True)
    name = Column(String)
    age = Column(Integer)
    folder_id = Column(String)
    
    birth_date = Column(String)
    family_history = Column(String)
    medical_history = Column(Text)
    # Dossier signalé urgent par un praticien : passe en tête de la file (US-024).
    urgent = Column(Boolean, nullable=False, default=False, server_default=false())
    # Praticien chargé de relire le dossier (US-127). Vide : « Non assigné ».
    reviewer_id = Column(String, ForeignKey("practitioners.id", ondelete="SET NULL"), nullable=True)
    reviewer = relationship("Practitioner")
    # Demande d'avis au relecteur (US-100) : None, "en_attente" ou "rendu".
    review_status = Column(String, nullable=True)
    review_requested_at = Column(DateTime, nullable=True)
    # Dates de suivi (US-028). Vides pour les dossiers créés avant leur ajout :
    # mieux vaut « activité inconnue » qu'une date inventée.
    created_at = Column(DateTime, nullable=True, default=datetime.utcnow)
    updated_at = Column(DateTime, nullable=True, default=datetime.utcnow, onupdate=datetime.utcnow)

    # Ordre d'import : la première lame reste celle ouverte par défaut (US-043).
    biopsies = relationship(
        "Biopsy", back_populates="patient", cascade="all, delete", order_by="Biopsy.id"
    )
    extractions = relationship("Extraction", back_populates="patient", cascade="all, delete")
    radiology_studies = relationship("RadiologyStudy", back_populates="patient", cascade="all, delete")
    # Un seul compte rendu par dossier, quel que soit le nombre de lames (US-130).
    workflow = relationship(
        "WorkflowState",
        back_populates="patient",
        uselist=False,
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    # Analyses IA lancées sur les lames du dossier (US-131).
    analysis_jobs = relationship(
        "AnalysisJob",
        back_populates="patient",
        cascade="all, delete-orphan",
        passive_deletes=True,
        order_by="AnalysisJob.id",
    )

class Practitioner(Base):
    """Praticien connu de l'application (US-127).

    L'identifiant est celui du compte Supabase (`sub` du jeton). La ligne est
    créée ou mise à jour à chaque `GET /me` : un praticien apparaît dans la
    liste des relecteurs dès sa première connexion.
    """

    __tablename__ = "practitioners"
    id = Column(String, primary_key=True)
    display_name = Column(String, nullable=False)
    email = Column(String, nullable=True)
    profession = Column(String, nullable=True)
    last_seen_at = Column(DateTime, nullable=True)


class RadiologyStudy(Base):
    __tablename__ = "radiology_studies"
    id = Column(Integer, primary_key=True, index=True)
    patient_id = Column(Integer, ForeignKey("patients.id"))
    
    orthanc_study_id = Column(String)
    modality = Column(String)   
    description = Column(String) 
    date = Column(String)
    
    report = Column(Text, nullable=True)
    annotations = Column(Text, nullable=True)
    patient = relationship("Patient", back_populates="radiology_studies")

class Biopsy(Base):
    __tablename__ = "biopsies"
    id = Column(Integer, primary_key=True, index=True)
    patient_id = Column(Integer, ForeignKey("patients.id"))
    image_url = Column(String)
    status = Column(String)
    # Date d'import, montrée dans le sélecteur de lame (US-046). Vide pour
    # les lames importées avant son ajout.
    created_at = Column(DateTime, default=datetime.utcnow, nullable=True)
    patient = relationship("Patient", back_populates="biopsies")
    # Tracés dessinés sur la lame entière (US-130).
    drawings = relationship(
        "Drawing",
        back_populates="biopsy",
        cascade="all, delete-orphan",
        passive_deletes=True,
        order_by="Drawing.id",
    )

class Extraction(Base):
    __tablename__ = "extractions"
    id = Column(Integer, primary_key=True, index=True)
    patient_id = Column(Integer, ForeignKey("patients.id"))
    
    label = Column(String)
    dzi_url = Column(String) 
    x = Column(Integer, default=0)
    y = Column(Integer, default=0)
    w = Column(Integer, default=0)
    h = Column(Integer, default=0)
    created_at = Column(DateTime, default=datetime.utcnow)

    owner = Column(String, nullable=True)
    # Zone exportée (US-132) : lame d'origine et `sub` Supabase de l'auteur.
    biopsy_id = Column(Integer, ForeignKey("biopsies.id", ondelete="SET NULL"), nullable=True)
    owner_id = Column(String, nullable=True)

    # Formulaire Médical
    prelevement_type = Column(String, nullable=True)
    prelevement_date = Column(String, nullable=True)
    block_number = Column(String, nullable=True)
    fixation = Column(String, nullable=True)
    slide_count = Column(Integer, nullable=True)
    staining = Column(JSON, nullable=True) 

    macro_obs = Column(Text, nullable=True)
    micro_obs = Column(Text, nullable=True)
    histo_type = Column(String, nullable=True)
    sbr_grade = Column(String, nullable=True)
    margins = Column(String, nullable=True)
    hormonal_receptors = Column(String, nullable=True)
    diagnosis = Column(String, nullable=True)
    comments = Column(Text, nullable=True)

    status = Column(String, nullable=True)
    pathologist = Column(String, nullable=True)
    validation_date = Column(String, nullable=True)

    patient = relationship("Patient", back_populates="extractions")
    drawings = relationship("Drawing", back_populates="extraction", cascade="all, delete")

class Drawing(Base):
    __tablename__ = "drawings"
    id = Column(Integer, primary_key=True, index=True)
    # Un tracé appartient soit à une extraction (historique), soit à une
    # lame (US-130).
    extraction_id = Column(Integer, ForeignKey("extractions.id"))
    biopsy_id = Column(Integer, ForeignKey("biopsies.id", ondelete="CASCADE"), index=True)
    
    type = Column(String)  # 'rect', 'circle', 'polygon', 'text'
    x = Column(Float)
    y = Column(Float)
    w = Column(Float, nullable=True)
    h = Column(Float, nullable=True)
    radius = Column(Float, nullable=True)
    text = Column(String, nullable=True)
    points = Column(JSON, nullable=True) 

    author = Column(String, nullable=True)
    # `sub` Supabase de l'auteur : seul lui peut modifier ou effacer le tracé.
    author_id = Column(String, nullable=True)

    extraction = relationship("Extraction", back_populates="drawings")
    biopsy = relationship("Biopsy", back_populates="drawings")

class WorkflowState(Base):
    """Avancement du compte rendu anatomopathologique d'un dossier patient.

    Un seul par dossier (US-130) : il couvre toutes les lames du patient.
    """

    __tablename__ = "workflow_states"

    id = Column(Integer, primary_key=True, index=True)
    patient_id = Column(
        Integer,
        ForeignKey("patients.id", ondelete="CASCADE"),
        unique=True,
        index=True,
        nullable=False,
    )

    # Identifiant de l'etape en cours (voir workflow/constants.py).
    current_step = Column(String, nullable=False)
    # Renseigne quand la derniere etape a ete validee.
    completed_at = Column(DateTime, nullable=True)

    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    updated_at = Column(
        DateTime, default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False
    )

    patient = relationship("Patient", back_populates="workflow")
    steps = relationship(
        "WorkflowStepState",
        back_populates="workflow",
        cascade="all, delete-orphan",
        order_by="WorkflowStepState.position",
    )


class WorkflowStepState(Base):
    """Donnees saisies et validation d'une etape.

    `data` accueille l'integralite du formulaire OLGA : plus aucune saisie
    n'est perdue si un formulaire evolue cote OLGA.
    """

    __tablename__ = "workflow_step_states"
    __table_args__ = (UniqueConstraint("workflow_state_id", "step", name="uq_workflow_step"),)

    id = Column(Integer, primary_key=True, index=True)
    workflow_state_id = Column(
        Integer,
        ForeignKey("workflow_states.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )

    step = Column(String, nullable=False)
    position = Column(Integer, nullable=False)
    data = Column(JSON, nullable=False, default=dict)

    validated_at = Column(DateTime, nullable=True)
    validated_by = Column(String, nullable=True)

    updated_at = Column(
        DateTime, default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False
    )

    workflow = relationship("WorkflowState", back_populates="steps")


class AnalysisJob(Base):
    """Analyse IA d'une lame, exécutée en arrière-plan sur le serveur (US-131).

    `scope` : « zone » (la région `region`) ou « lame » (toute la lame, fond
    blanc exclu). `status` : en_attente, en_cours, terminee, echouee,
    annulee ou interrompue (serveur redémarré pendant le calcul).
    `result` : noyaux détectés et densité, jamais une probabilité de cancer.
    """

    __tablename__ = "analysis_jobs"

    id = Column(Integer, primary_key=True, index=True)
    patient_id = Column(
        Integer, ForeignKey("patients.id", ondelete="CASCADE"), index=True, nullable=False
    )
    biopsy_id = Column(
        Integer, ForeignKey("biopsies.id", ondelete="CASCADE"), index=True, nullable=False
    )
    scope = Column(String, nullable=False)
    region = Column(JSON, nullable=True)
    status = Column(String, nullable=False, default="en_attente")
    percent = Column(Integer, nullable=False, default=0)
    # Phase en cours ou motif d'échec, lisible par le praticien.
    message = Column(String, nullable=True)
    cancel_requested = Column(Boolean, nullable=False, default=False, server_default=false())
    result = Column(JSON, nullable=True)
    # Avis du praticien sur les zones de la carte tumorale (US-090), par nom
    # de zone. À part de `result`, qui pèse plusieurs Mo avec les contours.
    zone_opinions = Column(JSON, nullable=True)

    created_by = Column(String, nullable=True)
    created_by_id = Column(String, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    started_at = Column(DateTime, nullable=True)
    finished_at = Column(DateTime, nullable=True)

    patient = relationship("Patient", back_populates="analysis_jobs")
