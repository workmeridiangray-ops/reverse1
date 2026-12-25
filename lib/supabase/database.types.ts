
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "public": {
          Tables: {
            "appointment_requests": {
                  Row: {
                    "appointment_id": string | null,"clinic_id": string,"created_at": string,"decline_reason": string | null,"handled_at": string | null,"handled_by": string | null,"id": string,"patient_id": string,"preferred": string,"reason": string,"status": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "appointment_id"?: string | null,"clinic_id": string,"created_at"?: string,"decline_reason"?: string | null,"handled_at"?: string | null,"handled_by"?: string | null,"id"?: string,"patient_id": string,"preferred": string,"reason": string,"status"?: string,"updated_at"?: string
                  }
                  Update: {
                    "appointment_id"?: string | null,"clinic_id"?: string,"created_at"?: string,"decline_reason"?: string | null,"handled_at"?: string | null,"handled_by"?: string | null,"id"?: string,"patient_id"?: string,"preferred"?: string,"reason"?: string,"status"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "appointment_requests_appointment_id_clinic_id_fkey"
      columns: ["appointment_id","clinic_id"]
isOneToOne: false
      referencedRelation: "appointments"
      referencedColumns: ["id","clinic_id"]
    },{
      foreignKeyName: "appointment_requests_clinic_id_fkey"
      columns: ["clinic_id"]
isOneToOne: false
      referencedRelation: "clinics"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "appointment_requests_handled_by_clinic_id_fkey"
      columns: ["handled_by","clinic_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id","clinic_id"]
    },{
      foreignKeyName: "appointment_requests_patient_id_clinic_id_fkey"
      columns: ["patient_id","clinic_id"]
isOneToOne: false
      referencedRelation: "patients"
      referencedColumns: ["id","clinic_id"]
    }
                  ]
                },"appointments": {
                  Row: {
                    "cancelled_reason": string | null,"checked_in_at": string | null,"checked_in_by": string | null,"clinic_id": string,"completed_at": string | null,"created_at": string,"created_by": string | null,"doctor_id": string,"ends_at": string,"id": string,"patient_id": string,"reason": string | null,"room_id": string | null,"roomed_at": string | null,"starts_at": string,"status": Database["public"]['Enums']["appointment_status"],"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "cancelled_reason"?: string | null,"checked_in_at"?: string | null,"checked_in_by"?: string | null,"clinic_id": string,"completed_at"?: string | null,"created_at"?: string,"created_by"?: string | null,"doctor_id": string,"ends_at": string,"id"?: string,"patient_id": string,"reason"?: string | null,"room_id"?: string | null,"roomed_at"?: string | null,"starts_at": string,"status"?: Database["public"]['Enums']["appointment_status"],"updated_at"?: string
                  }
                  Update: {
                    "cancelled_reason"?: string | null,"checked_in_at"?: string | null,"checked_in_by"?: string | null,"clinic_id"?: string,"completed_at"?: string | null,"created_at"?: string,"created_by"?: string | null,"doctor_id"?: string,"ends_at"?: string,"id"?: string,"patient_id"?: string,"reason"?: string | null,"room_id"?: string | null,"roomed_at"?: string | null,"starts_at"?: string,"status"?: Database["public"]['Enums']["appointment_status"],"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "appointments_checked_in_by_fkey"
      columns: ["checked_in_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "appointments_clinic_id_fkey"
      columns: ["clinic_id"]
isOneToOne: false
      referencedRelation: "clinics"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "appointments_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "appointments_doctor_id_clinic_id_fkey"
      columns: ["doctor_id","clinic_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id","clinic_id"]
    },{
      foreignKeyName: "appointments_patient_id_clinic_id_fkey"
      columns: ["patient_id","clinic_id"]
isOneToOne: false
      referencedRelation: "patients"
      referencedColumns: ["id","clinic_id"]
    },{
      foreignKeyName: "appointments_room_id_clinic_id_fkey"
      columns: ["room_id","clinic_id"]
isOneToOne: false
      referencedRelation: "rooms"
      referencedColumns: ["id","clinic_id"]
    }
                  ]
                },"audit_log": {
                  Row: {
                    "action": string,"actor_id": string | null,"actor_role": Database["public"]['Enums']["app_role"] | null,"changed_fields": (string)[] | null,"clinic_id": string,"id": number,"occurred_at": string,"patient_id": string | null,"reason": string | null,"record_id": string | null,"table_name": string
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"actor_id"?: string | null,"actor_role"?: Database["public"]['Enums']["app_role"] | null,"changed_fields"?: (string)[] | null,"clinic_id": string,"id"?: never,"occurred_at"?: string,"patient_id"?: string | null,"reason"?: string | null,"record_id"?: string | null,"table_name": string
                  }
                  Update: {
                    "action"?: string,"actor_id"?: string | null,"actor_role"?: Database["public"]['Enums']["app_role"] | null,"changed_fields"?: (string)[] | null,"clinic_id"?: string,"id"?: never,"occurred_at"?: string,"patient_id"?: string | null,"reason"?: string | null,"record_id"?: string | null,"table_name"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "audit_log_clinic_id_fkey"
      columns: ["clinic_id"]
isOneToOne: false
      referencedRelation: "clinics"
      referencedColumns: ["id"]
    }
                  ]
                },"clinics": {
                  Row: {
                    "consent_form_version": string,"created_at": string,"currency": string,"id": string,"name": string,"timezone": string
                  }
                  ComputedFields: never
                  Insert: {
                    "consent_form_version"?: string,"created_at"?: string,"currency"?: string,"id"?: string,"name": string,"timezone"?: string
                  }
                  Update: {
                    "consent_form_version"?: string,"created_at"?: string,"currency"?: string,"id"?: string,"name"?: string,"timezone"?: string
                  }
                  Relationships: [
                    
                  ]
                },"consultation_addenda": {
                  Row: {
                    "author_id": string,"body": string,"clinic_id": string,"consultation_id": string,"created_at": string,"id": string,"kind": string,"patient_id": string,"section": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "author_id": string,"body": string,"clinic_id": string,"consultation_id": string,"created_at"?: string,"id"?: string,"kind": string,"patient_id": string,"section"?: string | null
                  }
                  Update: {
                    "author_id"?: string,"body"?: string,"clinic_id"?: string,"consultation_id"?: string,"created_at"?: string,"id"?: string,"kind"?: string,"patient_id"?: string,"section"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "consultation_addenda_author_id_clinic_id_fkey"
      columns: ["author_id","clinic_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id","clinic_id"]
    },{
      foreignKeyName: "consultation_addenda_clinic_id_fkey"
      columns: ["clinic_id"]
isOneToOne: false
      referencedRelation: "clinics"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "consultation_addenda_consultation_id_clinic_id_fkey"
      columns: ["consultation_id","clinic_id"]
isOneToOne: false
      referencedRelation: "consultations"
      referencedColumns: ["id","clinic_id"]
    },{
      foreignKeyName: "consultation_addenda_patient_id_clinic_id_fkey"
      columns: ["patient_id","clinic_id"]
isOneToOne: false
      referencedRelation: "patients"
      referencedColumns: ["id","clinic_id"]
    }
                  ]
                },"consultations": {
                  Row: {
                    "appointment_id": string | null,"assessment": string,"clinic_id": string,"created_at": string,"critical_reason": string | null,"doctor_id": string,"id": string,"is_critical": boolean,"objective": string,"patient_id": string,"plan": string,"signed_at": string | null,"signed_by": string | null,"subjective": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "appointment_id"?: string | null,"assessment"?: string,"clinic_id": string,"created_at"?: string,"critical_reason"?: string | null,"doctor_id": string,"id"?: string,"is_critical"?: boolean,"objective"?: string,"patient_id": string,"plan"?: string,"signed_at"?: string | null,"signed_by"?: string | null,"subjective"?: string,"updated_at"?: string
                  }
                  Update: {
                    "appointment_id"?: string | null,"assessment"?: string,"clinic_id"?: string,"created_at"?: string,"critical_reason"?: string | null,"doctor_id"?: string,"id"?: string,"is_critical"?: boolean,"objective"?: string,"patient_id"?: string,"plan"?: string,"signed_at"?: string | null,"signed_by"?: string | null,"subjective"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "consultations_appointment_id_clinic_id_fkey"
      columns: ["appointment_id","clinic_id"]
isOneToOne: false
      referencedRelation: "appointments"
      referencedColumns: ["id","clinic_id"]
    },{
      foreignKeyName: "consultations_clinic_id_fkey"
      columns: ["clinic_id"]
isOneToOne: false
      referencedRelation: "clinics"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "consultations_doctor_id_clinic_id_fkey"
      columns: ["doctor_id","clinic_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id","clinic_id"]
    },{
      foreignKeyName: "consultations_patient_id_clinic_id_fkey"
      columns: ["patient_id","clinic_id"]
isOneToOne: false
      referencedRelation: "patients"
      referencedColumns: ["id","clinic_id"]
    },{
      foreignKeyName: "consultations_signed_by_fkey"
      columns: ["signed_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"dispense_items": {
                  Row: {
                    "batch_expiry": string,"batch_id": string,"clinic_id": string,"dispense_id": string,"id": string,"mid_course": boolean,"quantity": number
                  }
                  ComputedFields: never
                  Insert: {
                    "batch_expiry": string,"batch_id": string,"clinic_id": string,"dispense_id": string,"id"?: string,"mid_course": boolean,"quantity": number
                  }
                  Update: {
                    "batch_expiry"?: string,"batch_id"?: string,"clinic_id"?: string,"dispense_id"?: string,"id"?: string,"mid_course"?: boolean,"quantity"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "dispense_items_batch_id_clinic_id_fkey"
      columns: ["batch_id","clinic_id"]
isOneToOne: false
      referencedRelation: "stock_batches"
      referencedColumns: ["id","clinic_id"]
    },{
      foreignKeyName: "dispense_items_clinic_id_fkey"
      columns: ["clinic_id"]
isOneToOne: false
      referencedRelation: "clinics"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "dispense_items_dispense_id_clinic_id_fkey"
      columns: ["dispense_id","clinic_id"]
isOneToOne: false
      referencedRelation: "dispenses"
      referencedColumns: ["id","clinic_id"]
    }
                  ]
                },"dispenses": {
                  Row: {
                    "allergy_flagged": boolean,"clinic_id": string,"cover_days": number | null,"dispensed_at": string,"dispensed_by": string,"fefo_skipped": boolean,"id": string,"mid_course": boolean,"patient_id": string,"pharmacist_note": string | null,"prescription_id": string,"product_id": string,"quantity": number
                  }
                  ComputedFields: never
                  Insert: {
                    "allergy_flagged": boolean,"clinic_id": string,"cover_days"?: number | null,"dispensed_at"?: string,"dispensed_by": string,"fefo_skipped": boolean,"id"?: string,"mid_course": boolean,"patient_id": string,"pharmacist_note"?: string | null,"prescription_id": string,"product_id": string,"quantity": number
                  }
                  Update: {
                    "allergy_flagged"?: boolean,"clinic_id"?: string,"cover_days"?: number | null,"dispensed_at"?: string,"dispensed_by"?: string,"fefo_skipped"?: boolean,"id"?: string,"mid_course"?: boolean,"patient_id"?: string,"pharmacist_note"?: string | null,"prescription_id"?: string,"product_id"?: string,"quantity"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "dispenses_clinic_id_fkey"
      columns: ["clinic_id"]
isOneToOne: false
      referencedRelation: "clinics"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "dispenses_dispensed_by_clinic_id_fkey"
      columns: ["dispensed_by","clinic_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id","clinic_id"]
    },{
      foreignKeyName: "dispenses_patient_id_clinic_id_fkey"
      columns: ["patient_id","clinic_id"]
isOneToOne: false
      referencedRelation: "patients"
      referencedColumns: ["id","clinic_id"]
    },{
      foreignKeyName: "dispenses_prescription_id_clinic_id_fkey"
      columns: ["prescription_id","clinic_id"]
isOneToOne: false
      referencedRelation: "prescriptions"
      referencedColumns: ["id","clinic_id"]
    },{
      foreignKeyName: "dispenses_product_id_clinic_id_fkey"
      columns: ["product_id","clinic_id"]
isOneToOne: false
      referencedRelation: "stock_products"
      referencedColumns: ["id","clinic_id"]
    }
                  ]
                },"invitations": {
                  Row: {
                    "accepted_at": string | null,"clinic_id": string,"created_at": string,"created_by": string,"email": string,"expires_at": string,"full_name": string,"id": string,"patient_id": string | null,"role": Database["public"]['Enums']["app_role"],"status": string,"token_hash": string
                  }
                  ComputedFields: never
                  Insert: {
                    "accepted_at"?: string | null,"clinic_id": string,"created_at"?: string,"created_by": string,"email": string,"expires_at": string,"full_name": string,"id"?: string,"patient_id"?: string | null,"role": Database["public"]['Enums']["app_role"],"status"?: string,"token_hash": string
                  }
                  Update: {
                    "accepted_at"?: string | null,"clinic_id"?: string,"created_at"?: string,"created_by"?: string,"email"?: string,"expires_at"?: string,"full_name"?: string,"id"?: string,"patient_id"?: string | null,"role"?: Database["public"]['Enums']["app_role"],"status"?: string,"token_hash"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "invitations_clinic_id_fkey"
      columns: ["clinic_id"]
isOneToOne: false
      referencedRelation: "clinics"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "invitations_created_by_clinic_id_fkey"
      columns: ["created_by","clinic_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id","clinic_id"]
    },{
      foreignKeyName: "invitations_patient_id_clinic_id_fkey"
      columns: ["patient_id","clinic_id"]
isOneToOne: false
      referencedRelation: "patients"
      referencedColumns: ["id","clinic_id"]
    }
                  ]
                },"invite_attempts": {
                  Row: {
                    "at": string,"bucket": string,"id": number
                  }
                  ComputedFields: never
                  Insert: {
                    "at"?: string,"bucket": string,"id"?: never
                  }
                  Update: {
                    "at"?: string,"bucket"?: string,"id"?: never
                  }
                  Relationships: [
                    
                  ]
                },"invoice_lines": {
                  Row: {
                    "clinic_id": string,"created_at": string,"description": string,"id": string,"invoice_id": string,"quantity": number,"unit_price_minor": number
                  }
                  ComputedFields: never
                  Insert: {
                    "clinic_id": string,"created_at"?: string,"description": string,"id"?: string,"invoice_id": string,"quantity": number,"unit_price_minor": number
                  }
                  Update: {
                    "clinic_id"?: string,"created_at"?: string,"description"?: string,"id"?: string,"invoice_id"?: string,"quantity"?: number,"unit_price_minor"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "invoice_lines_clinic_id_fkey"
      columns: ["clinic_id"]
isOneToOne: false
      referencedRelation: "clinics"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "invoice_lines_invoice_id_clinic_id_fkey"
      columns: ["invoice_id","clinic_id"]
isOneToOne: false
      referencedRelation: "invoice_balances"
      referencedColumns: ["invoice_id","clinic_id"]
    },{
      foreignKeyName: "invoice_lines_invoice_id_clinic_id_fkey"
      columns: ["invoice_id","clinic_id"]
isOneToOne: false
      referencedRelation: "invoices"
      referencedColumns: ["id","clinic_id"]
    }
                  ]
                },"invoices": {
                  Row: {
                    "appointment_id": string | null,"clinic_id": string,"created_at": string,"created_by": string | null,"currency": string,"id": string,"insurance_claimed_minor": number,"insurance_paid_minor": number,"insurance_settled_at": string | null,"insurance_status": Database["public"]['Enums']["insurance_status"],"insurer_name": string | null,"issued_at": string | null,"number": string,"patient_id": string,"state": Database["public"]['Enums']["invoice_state"],"updated_at": string,"void_reason": string | null,"voided_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "appointment_id"?: string | null,"clinic_id": string,"created_at"?: string,"created_by"?: string | null,"currency": string,"id"?: string,"insurance_claimed_minor"?: number,"insurance_paid_minor"?: number,"insurance_settled_at"?: string | null,"insurance_status"?: Database["public"]['Enums']["insurance_status"],"insurer_name"?: string | null,"issued_at"?: string | null,"number": string,"patient_id": string,"state"?: Database["public"]['Enums']["invoice_state"],"updated_at"?: string,"void_reason"?: string | null,"voided_at"?: string | null
                  }
                  Update: {
                    "appointment_id"?: string | null,"clinic_id"?: string,"created_at"?: string,"created_by"?: string | null,"currency"?: string,"id"?: string,"insurance_claimed_minor"?: number,"insurance_paid_minor"?: number,"insurance_settled_at"?: string | null,"insurance_status"?: Database["public"]['Enums']["insurance_status"],"insurer_name"?: string | null,"issued_at"?: string | null,"number"?: string,"patient_id"?: string,"state"?: Database["public"]['Enums']["invoice_state"],"updated_at"?: string,"void_reason"?: string | null,"voided_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "invoices_appointment_id_clinic_id_fkey"
      columns: ["appointment_id","clinic_id"]
isOneToOne: false
      referencedRelation: "appointments"
      referencedColumns: ["id","clinic_id"]
    },{
      foreignKeyName: "invoices_clinic_id_fkey"
      columns: ["clinic_id"]
isOneToOne: false
      referencedRelation: "clinics"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "invoices_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "invoices_patient_id_clinic_id_fkey"
      columns: ["patient_id","clinic_id"]
isOneToOne: false
      referencedRelation: "patients"
      referencedColumns: ["id","clinic_id"]
    }
                  ]
                },"lab_orders": {
                  Row: {
                    "cancelled_reason": string | null,"clinic_id": string,"clinical_notes": string | null,"collected_at": string | null,"collected_by": string | null,"consultation_id": string | null,"created_at": string,"id": string,"ordered_at": string,"ordered_by": string,"patient_id": string,"status": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "cancelled_reason"?: string | null,"clinic_id": string,"clinical_notes"?: string | null,"collected_at"?: string | null,"collected_by"?: string | null,"consultation_id"?: string | null,"created_at"?: string,"id"?: string,"ordered_at"?: string,"ordered_by": string,"patient_id": string,"status"?: string,"updated_at"?: string
                  }
                  Update: {
                    "cancelled_reason"?: string | null,"clinic_id"?: string,"clinical_notes"?: string | null,"collected_at"?: string | null,"collected_by"?: string | null,"consultation_id"?: string | null,"created_at"?: string,"id"?: string,"ordered_at"?: string,"ordered_by"?: string,"patient_id"?: string,"status"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "lab_orders_clinic_id_fkey"
      columns: ["clinic_id"]
isOneToOne: false
      referencedRelation: "clinics"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "lab_orders_collected_by_clinic_id_fkey"
      columns: ["collected_by","clinic_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id","clinic_id"]
    },{
      foreignKeyName: "lab_orders_consultation_id_clinic_id_fkey"
      columns: ["consultation_id","clinic_id"]
isOneToOne: false
      referencedRelation: "consultations"
      referencedColumns: ["id","clinic_id"]
    },{
      foreignKeyName: "lab_orders_ordered_by_clinic_id_fkey"
      columns: ["ordered_by","clinic_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id","clinic_id"]
    },{
      foreignKeyName: "lab_orders_patient_id_clinic_id_fkey"
      columns: ["patient_id","clinic_id"]
isOneToOne: false
      referencedRelation: "patients"
      referencedColumns: ["id","clinic_id"]
    }
                  ]
                },"lab_reference_ranges": {
                  Row: {
                    "age_max_years": number,"age_min_years": number,"clinic_id": string,"created_at": string,"critical_high": number | null,"critical_low": number | null,"high": number | null,"id": string,"low": number | null,"note": string | null,"reviewed_at": string | null,"reviewed_by": string | null,"reviewed_by_name": string | null,"sex": string,"test_type_id": string,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "age_max_years"?: number,"age_min_years"?: number,"clinic_id": string,"created_at"?: string,"critical_high"?: number | null,"critical_low"?: number | null,"high"?: number | null,"id"?: string,"low"?: number | null,"note"?: string | null,"reviewed_at"?: string | null,"reviewed_by"?: string | null,"reviewed_by_name"?: string | null,"sex"?: string,"test_type_id": string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "age_max_years"?: number,"age_min_years"?: number,"clinic_id"?: string,"created_at"?: string,"critical_high"?: number | null,"critical_low"?: number | null,"high"?: number | null,"id"?: string,"low"?: number | null,"note"?: string | null,"reviewed_at"?: string | null,"reviewed_by"?: string | null,"reviewed_by_name"?: string | null,"sex"?: string,"test_type_id"?: string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "lab_ranges_reviewed_by_fk"
      columns: ["reviewed_by","clinic_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id","clinic_id"]
    },{
      foreignKeyName: "lab_ranges_updated_by_fk"
      columns: ["updated_by","clinic_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id","clinic_id"]
    },{
      foreignKeyName: "lab_reference_ranges_clinic_id_fkey"
      columns: ["clinic_id"]
isOneToOne: false
      referencedRelation: "clinics"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "lab_reference_ranges_test_type_id_clinic_id_fkey"
      columns: ["test_type_id","clinic_id"]
isOneToOne: false
      referencedRelation: "lab_test_types"
      referencedColumns: ["id","clinic_id"]
    }
                  ]
                },"lab_results": {
                  Row: {
                    "acknowledged_at": string | null,"acknowledged_by": string | null,"clinic_id": string,"comment": string | null,"created_at": string,"entered_at": string | null,"entered_by": string | null,"flag": string | null,"id": string,"order_id": string,"patient_id": string,"range_id": string | null,"range_reviewed": boolean | null,"ref_critical_high": number | null,"ref_critical_low": number | null,"ref_high": number | null,"ref_low": number | null,"released_at": string | null,"released_by": string | null,"test_type_id": string,"unit": string,"updated_at": string,"value": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "acknowledged_at"?: string | null,"acknowledged_by"?: string | null,"clinic_id": string,"comment"?: string | null,"created_at"?: string,"entered_at"?: string | null,"entered_by"?: string | null,"flag"?: string | null,"id"?: string,"order_id": string,"patient_id": string,"range_id"?: string | null,"range_reviewed"?: boolean | null,"ref_critical_high"?: number | null,"ref_critical_low"?: number | null,"ref_high"?: number | null,"ref_low"?: number | null,"released_at"?: string | null,"released_by"?: string | null,"test_type_id": string,"unit": string,"updated_at"?: string,"value"?: number | null
                  }
                  Update: {
                    "acknowledged_at"?: string | null,"acknowledged_by"?: string | null,"clinic_id"?: string,"comment"?: string | null,"created_at"?: string,"entered_at"?: string | null,"entered_by"?: string | null,"flag"?: string | null,"id"?: string,"order_id"?: string,"patient_id"?: string,"range_id"?: string | null,"range_reviewed"?: boolean | null,"ref_critical_high"?: number | null,"ref_critical_low"?: number | null,"ref_high"?: number | null,"ref_low"?: number | null,"released_at"?: string | null,"released_by"?: string | null,"test_type_id"?: string,"unit"?: string,"updated_at"?: string,"value"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "lab_results_acknowledged_by_clinic_id_fkey"
      columns: ["acknowledged_by","clinic_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id","clinic_id"]
    },{
      foreignKeyName: "lab_results_clinic_id_fkey"
      columns: ["clinic_id"]
isOneToOne: false
      referencedRelation: "clinics"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "lab_results_entered_by_clinic_id_fkey"
      columns: ["entered_by","clinic_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id","clinic_id"]
    },{
      foreignKeyName: "lab_results_order_id_clinic_id_fkey"
      columns: ["order_id","clinic_id"]
isOneToOne: false
      referencedRelation: "lab_orders"
      referencedColumns: ["id","clinic_id"]
    },{
      foreignKeyName: "lab_results_patient_id_clinic_id_fkey"
      columns: ["patient_id","clinic_id"]
isOneToOne: false
      referencedRelation: "patients"
      referencedColumns: ["id","clinic_id"]
    },{
      foreignKeyName: "lab_results_range_id_clinic_id_fkey"
      columns: ["range_id","clinic_id"]
isOneToOne: false
      referencedRelation: "lab_reference_ranges"
      referencedColumns: ["id","clinic_id"]
    },{
      foreignKeyName: "lab_results_released_by_clinic_id_fkey"
      columns: ["released_by","clinic_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id","clinic_id"]
    },{
      foreignKeyName: "lab_results_test_type_id_clinic_id_fkey"
      columns: ["test_type_id","clinic_id"]
isOneToOne: false
      referencedRelation: "lab_test_types"
      referencedColumns: ["id","clinic_id"]
    }
                  ]
                },"lab_test_types": {
                  Row: {
                    "active": boolean,"clinic_id": string,"code": string,"created_at": string,"id": string,"name": string,"unit": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"clinic_id": string,"code": string,"created_at"?: string,"id"?: string,"name": string,"unit": string
                  }
                  Update: {
                    "active"?: boolean,"clinic_id"?: string,"code"?: string,"created_at"?: string,"id"?: string,"name"?: string,"unit"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "lab_test_types_clinic_id_fkey"
      columns: ["clinic_id"]
isOneToOne: false
      referencedRelation: "clinics"
      referencedColumns: ["id"]
    }
                  ]
                },"message_threads": {
                  Row: {
                    "awaiting": string,"category": string,"clinic_id": string,"closed_at": string | null,"closed_by": string | null,"created_at": string,"id": string,"last_message_at": string,"patient_id": string,"status": string,"subject": string,"urgent": boolean,"waiting_since": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "awaiting"?: string,"category": string,"clinic_id": string,"closed_at"?: string | null,"closed_by"?: string | null,"created_at"?: string,"id"?: string,"last_message_at"?: string,"patient_id": string,"status"?: string,"subject": string,"urgent"?: boolean,"waiting_since"?: string | null
                  }
                  Update: {
                    "awaiting"?: string,"category"?: string,"clinic_id"?: string,"closed_at"?: string | null,"closed_by"?: string | null,"created_at"?: string,"id"?: string,"last_message_at"?: string,"patient_id"?: string,"status"?: string,"subject"?: string,"urgent"?: boolean,"waiting_since"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "message_threads_clinic_id_fkey"
      columns: ["clinic_id"]
isOneToOne: false
      referencedRelation: "clinics"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "message_threads_closed_by_clinic_id_fkey"
      columns: ["closed_by","clinic_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id","clinic_id"]
    },{
      foreignKeyName: "message_threads_patient_id_clinic_id_fkey"
      columns: ["patient_id","clinic_id"]
isOneToOne: false
      referencedRelation: "patients"
      referencedColumns: ["id","clinic_id"]
    }
                  ]
                },"messages": {
                  Row: {
                    "body": string,"clinic_id": string,"created_at": string,"id": string,"sender_id": string,"sender_role": Database["public"]['Enums']["app_role"],"thread_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "body": string,"clinic_id": string,"created_at"?: string,"id"?: string,"sender_id": string,"sender_role": Database["public"]['Enums']["app_role"],"thread_id": string
                  }
                  Update: {
                    "body"?: string,"clinic_id"?: string,"created_at"?: string,"id"?: string,"sender_id"?: string,"sender_role"?: Database["public"]['Enums']["app_role"],"thread_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "messages_clinic_id_fkey"
      columns: ["clinic_id"]
isOneToOne: false
      referencedRelation: "clinics"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "messages_sender_id_clinic_id_fkey"
      columns: ["sender_id","clinic_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id","clinic_id"]
    },{
      foreignKeyName: "messages_thread_id_clinic_id_fkey"
      columns: ["thread_id","clinic_id"]
isOneToOne: false
      referencedRelation: "message_threads"
      referencedColumns: ["id","clinic_id"]
    }
                  ]
                },"patient_allergies": {
                  Row: {
                    "allergen": string | null,"allergen_class": string | null,"clinic_id": string,"created_at": string,"id": string,"kind": string,"patient_id": string,"reaction": string | null,"recorded_at": string,"recorded_by": string | null,"removed_at": string | null,"removed_by": string | null,"removed_reason": string | null,"severity": Database["public"]['Enums']["allergy_severity"] | null
                  }
                  ComputedFields: never
                  Insert: {
                    "allergen"?: string | null,"allergen_class"?: string | null,"clinic_id": string,"created_at"?: string,"id"?: string,"kind": string,"patient_id": string,"reaction"?: string | null,"recorded_at"?: string,"recorded_by"?: string | null,"removed_at"?: string | null,"removed_by"?: string | null,"removed_reason"?: string | null,"severity"?: Database["public"]['Enums']["allergy_severity"] | null
                  }
                  Update: {
                    "allergen"?: string | null,"allergen_class"?: string | null,"clinic_id"?: string,"created_at"?: string,"id"?: string,"kind"?: string,"patient_id"?: string,"reaction"?: string | null,"recorded_at"?: string,"recorded_by"?: string | null,"removed_at"?: string | null,"removed_by"?: string | null,"removed_reason"?: string | null,"severity"?: Database["public"]['Enums']["allergy_severity"] | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "patient_allergies_clinic_id_fkey"
      columns: ["clinic_id"]
isOneToOne: false
      referencedRelation: "clinics"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "patient_allergies_patient_id_clinic_id_fkey"
      columns: ["patient_id","clinic_id"]
isOneToOne: false
      referencedRelation: "patients"
      referencedColumns: ["id","clinic_id"]
    },{
      foreignKeyName: "patient_allergies_recorded_by_clinic_id_fkey"
      columns: ["recorded_by","clinic_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id","clinic_id"]
    },{
      foreignKeyName: "patient_allergies_removed_by_clinic_id_fkey"
      columns: ["removed_by","clinic_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id","clinic_id"]
    }
                  ]
                },"patients": {
                  Row: {
                    "address": string | null,"archived_at": string | null,"auth_user_id": string | null,"clinic_id": string,"consent_communication": boolean,"consent_data_processing_at": string | null,"consent_recorded_by": string | null,"consent_treatment_at": string | null,"consent_version": string | null,"created_at": string,"date_of_birth": string,"email": string | null,"family_name": string,"given_name": string,"id": string,"mrn": string,"phone": string | null,"sex_at_birth": Database["public"]['Enums']["sex_at_birth"],"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "address"?: string | null,"archived_at"?: string | null,"auth_user_id"?: string | null,"clinic_id": string,"consent_communication"?: boolean,"consent_data_processing_at"?: string | null,"consent_recorded_by"?: string | null,"consent_treatment_at"?: string | null,"consent_version"?: string | null,"created_at"?: string,"date_of_birth": string,"email"?: string | null,"family_name": string,"given_name": string,"id"?: string,"mrn": string,"phone"?: string | null,"sex_at_birth"?: Database["public"]['Enums']["sex_at_birth"],"updated_at"?: string
                  }
                  Update: {
                    "address"?: string | null,"archived_at"?: string | null,"auth_user_id"?: string | null,"clinic_id"?: string,"consent_communication"?: boolean,"consent_data_processing_at"?: string | null,"consent_recorded_by"?: string | null,"consent_treatment_at"?: string | null,"consent_version"?: string | null,"created_at"?: string,"date_of_birth"?: string,"email"?: string | null,"family_name"?: string,"given_name"?: string,"id"?: string,"mrn"?: string,"phone"?: string | null,"sex_at_birth"?: Database["public"]['Enums']["sex_at_birth"],"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "patients_clinic_id_fkey"
      columns: ["clinic_id"]
isOneToOne: false
      referencedRelation: "clinics"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "patients_consent_recorded_by_fkey"
      columns: ["consent_recorded_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"payments": {
                  Row: {
                    "amount_minor": number,"clinic_id": string,"created_at": string,"id": string,"invoice_id": string,"method": Database["public"]['Enums']["payment_method"],"received_at": string,"received_by": string | null,"reference": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_minor": number,"clinic_id": string,"created_at"?: string,"id"?: string,"invoice_id": string,"method": Database["public"]['Enums']["payment_method"],"received_at"?: string,"received_by"?: string | null,"reference"?: string | null
                  }
                  Update: {
                    "amount_minor"?: number,"clinic_id"?: string,"created_at"?: string,"id"?: string,"invoice_id"?: string,"method"?: Database["public"]['Enums']["payment_method"],"received_at"?: string,"received_by"?: string | null,"reference"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "payments_clinic_id_fkey"
      columns: ["clinic_id"]
isOneToOne: false
      referencedRelation: "clinics"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "payments_invoice_id_clinic_id_fkey"
      columns: ["invoice_id","clinic_id"]
isOneToOne: false
      referencedRelation: "invoice_balances"
      referencedColumns: ["invoice_id","clinic_id"]
    },{
      foreignKeyName: "payments_invoice_id_clinic_id_fkey"
      columns: ["invoice_id","clinic_id"]
isOneToOne: false
      referencedRelation: "invoices"
      referencedColumns: ["id","clinic_id"]
    },{
      foreignKeyName: "payments_received_by_fkey"
      columns: ["received_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"prescriptions": {
                  Row: {
                    "allergy_check_status": string,"allergy_override_reason": string | null,"clinic_id": string,"consultation_id": string | null,"created_at": string,"dose": string,"drug_classes": (string)[],"drug_name": string,"duration_days": number | null,"frequency": string,"id": string,"patient_id": string,"prescriber_id": string,"route": string,"status": Database["public"]['Enums']["prescription_status"],"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "allergy_check_status"?: string,"allergy_override_reason"?: string | null,"clinic_id": string,"consultation_id"?: string | null,"created_at"?: string,"dose": string,"drug_classes"?: (string)[],"drug_name": string,"duration_days"?: number | null,"frequency": string,"id"?: string,"patient_id": string,"prescriber_id": string,"route": string,"status"?: Database["public"]['Enums']["prescription_status"],"updated_at"?: string
                  }
                  Update: {
                    "allergy_check_status"?: string,"allergy_override_reason"?: string | null,"clinic_id"?: string,"consultation_id"?: string | null,"created_at"?: string,"dose"?: string,"drug_classes"?: (string)[],"drug_name"?: string,"duration_days"?: number | null,"frequency"?: string,"id"?: string,"patient_id"?: string,"prescriber_id"?: string,"route"?: string,"status"?: Database["public"]['Enums']["prescription_status"],"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "prescriptions_clinic_id_fkey"
      columns: ["clinic_id"]
isOneToOne: false
      referencedRelation: "clinics"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "prescriptions_consultation_id_clinic_id_fkey"
      columns: ["consultation_id","clinic_id"]
isOneToOne: false
      referencedRelation: "consultations"
      referencedColumns: ["id","clinic_id"]
    },{
      foreignKeyName: "prescriptions_patient_id_clinic_id_fkey"
      columns: ["patient_id","clinic_id"]
isOneToOne: false
      referencedRelation: "patients"
      referencedColumns: ["id","clinic_id"]
    },{
      foreignKeyName: "prescriptions_prescriber_id_clinic_id_fkey"
      columns: ["prescriber_id","clinic_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id","clinic_id"]
    }
                  ]
                },"profiles": {
                  Row: {
                    "active": boolean,"clinic_id": string,"created_at": string,"full_name": string,"id": string,"role": Database["public"]['Enums']["app_role"],"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"clinic_id": string,"created_at"?: string,"full_name": string,"id": string,"role": Database["public"]['Enums']["app_role"],"updated_at"?: string
                  }
                  Update: {
                    "active"?: boolean,"clinic_id"?: string,"created_at"?: string,"full_name"?: string,"id"?: string,"role"?: Database["public"]['Enums']["app_role"],"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "profiles_clinic_id_fkey"
      columns: ["clinic_id"]
isOneToOne: false
      referencedRelation: "clinics"
      referencedColumns: ["id"]
    }
                  ]
                },"refunds": {
                  Row: {
                    "amount_minor": number,"clinic_id": string,"decided_at": string | null,"decided_by": string | null,"decision_note": string | null,"id": string,"invoice_id": string,"patient_id": string,"payment_id": string,"reason": string,"requested_at": string,"requested_by": string,"status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_minor": number,"clinic_id": string,"decided_at"?: string | null,"decided_by"?: string | null,"decision_note"?: string | null,"id"?: string,"invoice_id": string,"patient_id": string,"payment_id": string,"reason": string,"requested_at"?: string,"requested_by": string,"status"?: string
                  }
                  Update: {
                    "amount_minor"?: number,"clinic_id"?: string,"decided_at"?: string | null,"decided_by"?: string | null,"decision_note"?: string | null,"id"?: string,"invoice_id"?: string,"patient_id"?: string,"payment_id"?: string,"reason"?: string,"requested_at"?: string,"requested_by"?: string,"status"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "refunds_clinic_id_fkey"
      columns: ["clinic_id"]
isOneToOne: false
      referencedRelation: "clinics"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "refunds_decided_by_clinic_id_fkey"
      columns: ["decided_by","clinic_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id","clinic_id"]
    },{
      foreignKeyName: "refunds_invoice_id_clinic_id_fkey"
      columns: ["invoice_id","clinic_id"]
isOneToOne: false
      referencedRelation: "invoice_balances"
      referencedColumns: ["invoice_id","clinic_id"]
    },{
      foreignKeyName: "refunds_invoice_id_clinic_id_fkey"
      columns: ["invoice_id","clinic_id"]
isOneToOne: false
      referencedRelation: "invoices"
      referencedColumns: ["id","clinic_id"]
    },{
      foreignKeyName: "refunds_patient_id_clinic_id_fkey"
      columns: ["patient_id","clinic_id"]
isOneToOne: false
      referencedRelation: "patients"
      referencedColumns: ["id","clinic_id"]
    },{
      foreignKeyName: "refunds_payment_id_clinic_id_fkey"
      columns: ["payment_id","clinic_id"]
isOneToOne: false
      referencedRelation: "payments"
      referencedColumns: ["id","clinic_id"]
    },{
      foreignKeyName: "refunds_requested_by_clinic_id_fkey"
      columns: ["requested_by","clinic_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id","clinic_id"]
    }
                  ]
                },"rooms": {
                  Row: {
                    "clinic_id": string,"created_at": string,"id": string,"kind": string,"name": string,"out_of_service": boolean,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "clinic_id": string,"created_at"?: string,"id"?: string,"kind"?: string,"name": string,"out_of_service"?: boolean,"updated_at"?: string
                  }
                  Update: {
                    "clinic_id"?: string,"created_at"?: string,"id"?: string,"kind"?: string,"name"?: string,"out_of_service"?: boolean,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "rooms_clinic_id_fkey"
      columns: ["clinic_id"]
isOneToOne: false
      referencedRelation: "clinics"
      referencedColumns: ["id"]
    }
                  ]
                },"stock_batches": {
                  Row: {
                    "batch_number": string,"clinic_id": string,"created_at": string,"expiry_date": string,"id": string,"product_id": string,"quantity_on_hand": number,"quantity_received": number,"received_at": string,"received_by": string | null,"status": string,"status_note": string | null,"supplier": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "batch_number": string,"clinic_id": string,"created_at"?: string,"expiry_date": string,"id"?: string,"product_id": string,"quantity_on_hand"?: number,"quantity_received": number,"received_at"?: string,"received_by"?: string | null,"status"?: string,"status_note"?: string | null,"supplier"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "batch_number"?: string,"clinic_id"?: string,"created_at"?: string,"expiry_date"?: string,"id"?: string,"product_id"?: string,"quantity_on_hand"?: number,"quantity_received"?: number,"received_at"?: string,"received_by"?: string | null,"status"?: string,"status_note"?: string | null,"supplier"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "stock_batches_clinic_id_fkey"
      columns: ["clinic_id"]
isOneToOne: false
      referencedRelation: "clinics"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "stock_batches_product_id_clinic_id_fkey"
      columns: ["product_id","clinic_id"]
isOneToOne: false
      referencedRelation: "stock_products"
      referencedColumns: ["id","clinic_id"]
    },{
      foreignKeyName: "stock_batches_received_by_clinic_id_fkey"
      columns: ["received_by","clinic_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id","clinic_id"]
    }
                  ]
                },"stock_movements": {
                  Row: {
                    "batch_id": string,"clinic_id": string,"created_at": string,"created_by": string | null,"delta": number,"dispense_id": string | null,"id": number,"note": string | null,"reason": string
                  }
                  ComputedFields: never
                  Insert: {
                    "batch_id": string,"clinic_id": string,"created_at"?: string,"created_by"?: string | null,"delta": number,"dispense_id"?: string | null,"id"?: never,"note"?: string | null,"reason": string
                  }
                  Update: {
                    "batch_id"?: string,"clinic_id"?: string,"created_at"?: string,"created_by"?: string | null,"delta"?: number,"dispense_id"?: string | null,"id"?: never,"note"?: string | null,"reason"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "stock_movements_batch_id_clinic_id_fkey"
      columns: ["batch_id","clinic_id"]
isOneToOne: false
      referencedRelation: "stock_batches"
      referencedColumns: ["id","clinic_id"]
    },{
      foreignKeyName: "stock_movements_clinic_id_fkey"
      columns: ["clinic_id"]
isOneToOne: false
      referencedRelation: "clinics"
      referencedColumns: ["id"]
    }
                  ]
                },"stock_products": {
                  Row: {
                    "active": boolean,"clinic_id": string,"created_at": string,"drug_classes": (string)[],"id": string,"name": string,"reorder_level": number,"unit": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"clinic_id": string,"created_at"?: string,"drug_classes"?: (string)[],"id"?: string,"name": string,"reorder_level"?: number,"unit"?: string
                  }
                  Update: {
                    "active"?: boolean,"clinic_id"?: string,"created_at"?: string,"drug_classes"?: (string)[],"id"?: string,"name"?: string,"reorder_level"?: number,"unit"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "stock_products_clinic_id_fkey"
      columns: ["clinic_id"]
isOneToOne: false
      referencedRelation: "clinics"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            "invoice_balances": {
                  Row: {
                    "appointment_id": string | null,"balance_due_minor": number | null,"clinic_id": string,"created_at": string,"currency": string,"insurance_adjustment_minor": number | null,"insurance_claimed_minor": number | null,"insurance_paid_minor": number | null,"insurance_status": Database["public"]['Enums']["insurance_status"],"invoice_id": string,"issued_at": string | null,"number": string,"patient_due_now_minor": number | null,"patient_id": string,"patient_paid_minor": number | null,"patient_responsibility_minor": number | null,"payment_status": string | null,"refunded_minor": number | null,"state": Database["public"]['Enums']["invoice_state"],"total_minor": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "invoices_appointment_id_clinic_id_fkey"
      columns: ["appointment_id","clinic_id"]
isOneToOne: false
      referencedRelation: "appointments"
      referencedColumns: ["id","clinic_id"]
    },{
      foreignKeyName: "invoices_clinic_id_fkey"
      columns: ["clinic_id"]
isOneToOne: false
      referencedRelation: "clinics"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "invoices_patient_id_clinic_id_fkey"
      columns: ["patient_id","clinic_id"]
isOneToOne: false
      referencedRelation: "patients"
      referencedColumns: ["id","clinic_id"]
    }
                  ]
                }
          }
          Functions: {
            "accept_invitation":
{ Args: { "p_hash": string,"p_user": string }; Returns: undefined
                           },
"adjust_stock":
{ Args: { "p_batch": string,"p_delta": number,"p_note": string,"p_reason": string }; Returns: undefined
                           },
"allow_invite_attempt":
{ Args: { "p_bucket": string,"p_limit": number,"p_window_seconds": number }; Returns: boolean
                           },
"analytics_lab_durations":
{ Args: { "p_from": string,"p_to": string }; Returns: {
              "kind": string,"minutes": number
            }[]
                           },
"create_lab_order":
{ Args: { "p_consultation": string,"p_notes"?: string,"p_patient": string,"p_tests": (string)[] }; Returns: string
                           },
"dispense_prescription":
{ Args: { "p_allocations": Json,"p_cover_days": number,"p_note": string,"p_prescription": string,"p_product": string }; Returns: string
                           },
"log_record_access":
{ Args: { "p_reason"?: string,"p_record_id": string,"p_table": string }; Returns: undefined
                           },
"lookup_invitation":
{ Args: { "p_hash": string }; Returns: {
              "clinic_name": string,"email": string,"full_name": string,"id": string,"role": Database["public"]['Enums']["app_role"],"state": string
            }[]
                           },
"set_message_thread_status":
{ Args: { "p_status": string,"p_thread": string }; Returns: undefined
                           },
"start_message_thread":
{ Args: { "p_body": string,"p_category": string,"p_subject": string }; Returns: string
                           },
"update_my_details":
{ Args: { "p_address": string,"p_communication": boolean,"p_email": string,"p_phone": string }; Returns: undefined
                           }
          }
          Enums: {
            "allergy_severity": "mild"|"moderate"|"severe","app_role": "admin"|"doctor"|"receptionist"|"lab"|"pharmacist"|"patient","appointment_status": "scheduled"|"arrived"|"in_room"|"completed"|"cancelled"|"no_show","insurance_status": "none"|"pending"|"settled"|"denied","invoice_state": "draft"|"issued"|"void","payment_method": "cash"|"card"|"bank_transfer"|"other","prescription_status": "draft"|"active"|"cancelled"|"dispensed","sex_at_birth": "female"|"male"|"intersex"|"unknown"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Insert: infer I
    }
    ? I
    : never
  : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Update: infer U
    }
    ? U
    : never
  : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "public": {
          Enums: {
            "allergy_severity": ["mild", "moderate", "severe"],"app_role": ["admin", "doctor", "receptionist", "lab", "pharmacist", "patient"],"appointment_status": ["scheduled", "arrived", "in_room", "completed", "cancelled", "no_show"],"insurance_status": ["none", "pending", "settled", "denied"],"invoice_state": ["draft", "issued", "void"],"payment_method": ["cash", "card", "bank_transfer", "other"],"prescription_status": ["draft", "active", "cancelled", "dispensed"],"sex_at_birth": ["female", "male", "intersex", "unknown"]
          }
        }
} as const
