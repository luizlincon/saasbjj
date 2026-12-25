export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.15"
  }
  public: {
    Tables: {
      consortium_audit_logs: {
        Row: {
          academia_id: string
          id: number
          at: string
          actor: string|null
          action: string
          entity: string
          entity_id: string|null
          group_id: string|null
          details: Json
        }
        Insert: {
          academia_id?: string
          id?: number
          at?: string
          actor?: string|null
          action: string
          entity: string
          entity_id?: string|null
          group_id?: string|null
          details?: Json
        }
        Update: {
          academia_id?: string
          id?: number
          at?: string
          actor?: string|null
          action?: string
          entity?: string
          entity_id?: string|null
          group_id?: string|null
          details?: Json
        }
        Relationships: []
      }
      consortium_deliveries: {
        Row: {
          academia_id: string
          id: string
          member_id: string
          draw_id: string|null
          status: string
          contemplated_at: string|null
          authorized_by: string|null
          authorized_at: string|null
          delivered_at: string|null
          delivered_by: string|null
          receipt_document_id: string|null
          notes: string|null
          created_at: string
          updated_at: string
        }
        Insert: {
          academia_id?: string
          id?: string
          member_id: string
          draw_id?: string|null
          status?: string
          contemplated_at?: string|null
          authorized_by?: string|null
          authorized_at?: string|null
          delivered_at?: string|null
          delivered_by?: string|null
          receipt_document_id?: string|null
          notes?: string|null
          created_at?: string
          updated_at?: string
        }
        Update: {
          academia_id?: string
          id?: string
          member_id?: string
          draw_id?: string|null
          status?: string
          contemplated_at?: string|null
          authorized_by?: string|null
          authorized_at?: string|null
          delivered_at?: string|null
          delivered_by?: string|null
          receipt_document_id?: string|null
          notes?: string|null
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      consortium_documents: {
        Row: {
          academia_id: string
          id: string
          group_id: string|null
          member_id: string|null
          kind: string
          file_name: string
          mime_type: string
          size_bytes: number
          storage_path: string
          uploaded_by: string|null
          created_at: string
        }
        Insert: {
          academia_id?: string
          id?: string
          group_id?: string|null
          member_id?: string|null
          kind: string
          file_name: string
          mime_type: string
          size_bytes: number
          storage_path: string
          uploaded_by?: string|null
          created_at?: string
        }
        Update: {
          academia_id?: string
          id?: string
          group_id?: string|null
          member_id?: string|null
          kind?: string
          file_name?: string
          mime_type?: string
          size_bytes?: number
          storage_path?: string
          uploaded_by?: string|null
          created_at?: string
        }
        Relationships: []
      }
      consortium_draws: {
        Row: {
          academia_id: string
          id: string
          group_id: string
          reference: string
          authority: string|null
          drawn_at: string
          result: string
          winner_member_id: string|null
          proof_document_id: string|null
          status: string
          homologated_by: string|null
          homologated_at: string|null
          created_by: string|null
          created_at: string
          lottery_number: string|null
          eligible_member_ids: string[]|null
          void_reason: string|null
          voided_by: string|null
          voided_at: string|null
        }
        Insert: {
          academia_id?: string
          id?: string
          group_id: string
          reference: string
          authority?: string|null
          drawn_at: string
          result: string
          winner_member_id?: string|null
          proof_document_id?: string|null
          status?: string
          homologated_by?: string|null
          homologated_at?: string|null
          created_by?: string|null
          created_at?: string
          lottery_number?: string|null
          eligible_member_ids?: string[]|null
          void_reason?: string|null
          voided_by?: string|null
          voided_at?: string|null
        }
        Update: {
          academia_id?: string
          id?: string
          group_id?: string
          reference?: string
          authority?: string|null
          drawn_at?: string
          result?: string
          winner_member_id?: string|null
          proof_document_id?: string|null
          status?: string
          homologated_by?: string|null
          homologated_at?: string|null
          created_by?: string|null
          created_at?: string
          lottery_number?: string|null
          eligible_member_ids?: string[]|null
          void_reason?: string|null
          voided_by?: string|null
          voided_at?: string|null
        }
        Relationships: []
      }
      consortium_groups: {
        Row: {
          academia_id: string
          id: string
          code: string
          name: string
          product_name: string
          product_amount: number
          admin_fee_pct: number
          cancel_free_days: number
          cancel_retention_pct: number
          admin_fee_amount: number
          total_amount: number
          max_members: number | null
          installments_count: number
          installment_amount: number
          due_day: number
          start_date: string
          end_date: string|null
          unit: string
          status: string
          rules_notes: string|null
          created_by: string|null
          created_at: string
          updated_at: string
        }
        Insert: {
          academia_id?: string
          id?: string
          code: string
          name: string
          product_name?: string
          product_amount: number
          admin_fee_pct?: number
          cancel_free_days?: number
          cancel_retention_pct?: number
          admin_fee_amount: number
          total_amount: number
          max_members?: number | null
          installments_count?: number
          installment_amount: number
          due_day?: number
          start_date: string
          end_date?: string|null
          unit?: string
          status?: string
          rules_notes?: string|null
          created_by?: string|null
          created_at?: string
          updated_at?: string
        }
        Update: {
          academia_id?: string
          id?: string
          code?: string
          name?: string
          product_name?: string
          product_amount?: number
          admin_fee_pct?: number
          cancel_free_days?: number
          cancel_retention_pct?: number
          admin_fee_amount?: number
          total_amount?: number
          max_members?: number | null
          installments_count?: number
          installment_amount?: number
          due_day?: number
          start_date?: string
          end_date?: string|null
          unit?: string
          status?: string
          rules_notes?: string|null
          created_by?: string|null
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      consortium_installments: {
        Row: {
          academia_id: string
          id: string
          member_id: string
          number: number
          due_date: string
          amount: number
          status: string
          paid_at: string|null
          paid_amount: number|null
          asaas_payment_id: string|null
          invoice_url: string|null
          pix_copy_paste: string|null
          created_at: string
          updated_at: string
        }
        Insert: {
          academia_id?: string
          id?: string
          member_id: string
          number: number
          due_date: string
          amount: number
          status?: string
          paid_at?: string|null
          paid_amount?: number|null
          asaas_payment_id?: string|null
          invoice_url?: string|null
          pix_copy_paste?: string|null
          created_at?: string
          updated_at?: string
        }
        Update: {
          academia_id?: string
          id?: string
          member_id?: string
          number?: number
          due_date?: string
          amount?: number
          status?: string
          paid_at?: string|null
          paid_amount?: number|null
          asaas_payment_id?: string|null
          invoice_url?: string|null
          pix_copy_paste?: string|null
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      consortium_withdrawals: {
        Row: {
          academia_id: string
          id: string
          member_id: string
          group_id: string
          requested_at: string
          joined_at: string
          paid_total: number
          free_period: boolean
          retained: number
          refund_due: number
          refund_status: string
          refunded_at: string|null
          refunded_by: string|null
          note: string|null
          created_by: string|null
          created_at: string
        }
        Insert: {
          academia_id?: string
          id?: string
          member_id: string
          group_id: string
          requested_at?: string
          joined_at: string
          paid_total: number
          free_period: boolean
          retained: number
          refund_due: number
          refund_status?: string
          refunded_at?: string|null
          refunded_by?: string|null
          note?: string|null
          created_by?: string|null
          created_at?: string
        }
        Update: {
          academia_id?: string
          id?: string
          member_id?: string
          group_id?: string
          requested_at?: string
          joined_at?: string
          paid_total?: number
          free_period?: boolean
          retained?: number
          refund_due?: number
          refund_status?: string
          refunded_at?: string|null
          refunded_by?: string|null
          note?: string|null
          created_by?: string|null
          created_at?: string
        }
        Relationships: []
      }
      consortium_members: {
        Row: {
          academia_id: string
          id: string
          group_id: string
          student_id: string
          payer_guardian_id: string|null
          quota_number: number
          kimono_model: string|null
          kimono_size: string|null
          kimono_color: string|null
          joined_at: string
          status: string
          notes: string|null
          regulation_accepted_at: string|null
          regulation_accepted_by: string|null
          regulation_text: string|null
          created_by: string|null
          created_at: string
          updated_at: string
        }
        Insert: {
          academia_id?: string
          id?: string
          group_id: string
          student_id: string
          payer_guardian_id?: string|null
          quota_number: number
          kimono_model?: string|null
          kimono_size?: string|null
          kimono_color?: string|null
          joined_at?: string
          status?: string
          notes?: string|null
          regulation_accepted_at?: string|null
          regulation_accepted_by?: string|null
          regulation_text?: string|null
          created_by?: string|null
          created_at?: string
          updated_at?: string
        }
        Update: {
          academia_id?: string
          id?: string
          group_id?: string
          student_id?: string
          payer_guardian_id?: string|null
          quota_number?: number
          kimono_model?: string|null
          kimono_size?: string|null
          kimono_color?: string|null
          joined_at?: string
          status?: string
          notes?: string|null
          regulation_accepted_at?: string|null
          regulation_accepted_by?: string|null
          regulation_text?: string|null
          created_by?: string|null
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      consortium_payments: {
        Row: {
          academia_id: string
          id: string
          installment_id: string
          amount: number
          method: string
          source: string
          paid_at: string
          received_by: string|null
          proof_document_id: string|null
          note: string|null
          created_at: string
        }
        Insert: {
          academia_id?: string
          id?: string
          installment_id: string
          amount: number
          method: string
          source: string
          paid_at?: string
          received_by?: string|null
          proof_document_id?: string|null
          note?: string|null
          created_at?: string
        }
        Update: {
          academia_id?: string
          id?: string
          installment_id?: string
          amount?: number
          method?: string
          source?: string
          paid_at?: string
          received_by?: string|null
          proof_document_id?: string|null
          note?: string|null
          created_at?: string
        }
        Relationships: []
      }
      academy_settings: {
        Row: {
          academia_id: string
          address: string | null
          closed_days: Json
          due_days: number[]
          email: string | null
          facial_match_threshold: number | null
          geo_radius_m: number
          holidays: Json
          id: boolean
          juros_mensal_percent: number
          latitude: number | null
          logo_url: string | null
          longitude: number | null
          multa_percent: number
          name: string
          opening_hours: Json
          phone: string | null
          updated_at: string
          whatsapp: string | null
        }
        Insert: {
          academia_id?: string
          address?: string | null
          closed_days?: Json
          due_days?: number[]
          email?: string | null
          facial_match_threshold?: number | null
          geo_radius_m?: number
          holidays?: Json
          id?: boolean
          juros_mensal_percent?: number
          latitude?: number | null
          logo_url?: string | null
          longitude?: number | null
          multa_percent?: number
          name?: string
          opening_hours?: Json
          phone?: string | null
          updated_at?: string
          whatsapp?: string | null
        }
        Update: {
          academia_id?: string
          address?: string | null
          closed_days?: Json
          due_days?: number[]
          email?: string | null
          facial_match_threshold?: number | null
          geo_radius_m?: number
          holidays?: Json
          id?: boolean
          juros_mensal_percent?: number
          latitude?: number | null
          logo_url?: string | null
          longitude?: number | null
          multa_percent?: number
          name?: string
          opening_hours?: Json
          phone?: string | null
          updated_at?: string
          whatsapp?: string | null
        }
        Relationships: []
      }
      account_provisioning: {
        Row: {
          academia_id: string
          attempts: number
          charge_id: string | null
          created_at: string
          email: string
          error_message: string | null
          id: string
          people_id: string | null
          status: string
          student_id: string | null
          updated_at: string
          user_id: string | null
        }
        Insert: {
          academia_id?: string
          attempts?: number
          charge_id?: string | null
          created_at?: string
          email: string
          error_message?: string | null
          id?: string
          people_id?: string | null
          status?: string
          student_id?: string | null
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          academia_id?: string
          attempts?: number
          charge_id?: string | null
          created_at?: string
          email?: string
          error_message?: string | null
          id?: string
          people_id?: string | null
          status?: string
          student_id?: string | null
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "account_provisioning_charge_id_fkey"
            columns: ["charge_id"]
            isOneToOne: false
            referencedRelation: "charges"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "account_provisioning_people_id_fkey"
            columns: ["people_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "account_provisioning_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "student_financial_status"
            referencedColumns: ["student_id"]
          },
          {
            foreignKeyName: "account_provisioning_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_bootstrap: {
        Row: {
          code_hash: string
          created_at: string
          id: boolean
          used_at: string | null
          used_by: string | null
        }
        Insert: {
          code_hash: string
          created_at?: string
          id?: boolean
          used_at?: string | null
          used_by?: string | null
        }
        Update: {
          code_hash?: string
          created_at?: string
          id?: boolean
          used_at?: string | null
          used_by?: string | null
        }
        Relationships: []
      }
      asaas_customers: {
        Row: {
          academia_id: string
          asaas_customer_id: string
          created_at: string
          guardian_id: string | null
          id: string
          student_id: string | null
        }
        Insert: {
          academia_id?: string
          asaas_customer_id: string
          created_at?: string
          guardian_id?: string | null
          id?: string
          student_id?: string | null
        }
        Update: {
          academia_id?: string
          asaas_customer_id?: string
          created_at?: string
          guardian_id?: string | null
          id?: string
          student_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "asaas_customers_guardian_id_fkey"
            columns: ["guardian_id"]
            isOneToOne: false
            referencedRelation: "guardians"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "asaas_customers_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "student_financial_status"
            referencedColumns: ["student_id"]
          },
          {
            foreignKeyName: "asaas_customers_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      attendance: {
        Row: {
          academia_id: string
          attended_at: string
          attended_on: string
          class_id: string | null
          created_by: string | null
          id: string
          source: Database["public"]["Enums"]["attendance_source"]
          student_id: string
        }
        Insert: {
          academia_id?: string
          attended_at?: string
          attended_on?: string
          class_id?: string | null
          created_by?: string | null
          id?: string
          source?: Database["public"]["Enums"]["attendance_source"]
          student_id: string
        }
        Update: {
          academia_id?: string
          attended_at?: string
          attended_on?: string
          class_id?: string | null
          created_by?: string | null
          id?: string
          source?: Database["public"]["Enums"]["attendance_source"]
          student_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "attendance_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "classes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "student_financial_status"
            referencedColumns: ["student_id"]
          },
          {
            foreignKeyName: "attendance_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      biometric_audit_logs: {
        Row: {
          academia_id: string
          action: string
          created_at: string
          details: Json | null
          id: string
          performed_by: string
          student_id: string
        }
        Insert: {
          academia_id?: string
          action: string
          created_at?: string
          details?: Json | null
          id?: string
          performed_by: string
          student_id: string
        }
        Update: {
          academia_id?: string
          action?: string
          created_at?: string
          details?: Json | null
          id?: string
          performed_by?: string
          student_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "biometric_audit_logs_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "student_financial_status"
            referencedColumns: ["student_id"]
          },
          {
            foreignKeyName: "biometric_audit_logs_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      charges: {
        Row: {
          academia_id: string
          amount: number
          asaas_payment_id: string | null
          asaas_subscription_id: string | null
          cancelada_por_trava: boolean
          created_at: string
          created_by: string | null
          description: string | null
          due_date: string
          enrollment_id: string | null
          id: string
          invoice_url: string | null
          notes: string | null
          origin: string | null
          paid_amount: number | null
          paid_at: string | null
          payment_log: Json | null
          payment_method: Database["public"]["Enums"]["payment_method"] | null
          pix_copy_paste: string | null
          pix_qr_code: string | null
          product_id: string | null
          status: Database["public"]["Enums"]["charge_status"]
          student_id: string
          subscription_id: string | null
          updated_at: string
        }
        Insert: {
          academia_id?: string
          amount: number
          asaas_payment_id?: string | null
          asaas_subscription_id?: string | null
          cancelada_por_trava?: boolean
          created_at?: string
          created_by?: string | null
          description?: string | null
          due_date: string
          enrollment_id?: string | null
          id?: string
          invoice_url?: string | null
          notes?: string | null
          origin?: string | null
          paid_amount?: number | null
          paid_at?: string | null
          payment_log?: Json | null
          payment_method?: Database["public"]["Enums"]["payment_method"] | null
          pix_copy_paste?: string | null
          pix_qr_code?: string | null
          product_id?: string | null
          status?: Database["public"]["Enums"]["charge_status"]
          student_id: string
          subscription_id?: string | null
          updated_at?: string
        }
        Update: {
          academia_id?: string
          amount?: number
          asaas_payment_id?: string | null
          asaas_subscription_id?: string | null
          cancelada_por_trava?: boolean
          created_at?: string
          created_by?: string | null
          description?: string | null
          due_date?: string
          enrollment_id?: string | null
          id?: string
          invoice_url?: string | null
          notes?: string | null
          origin?: string | null
          paid_amount?: number | null
          paid_at?: string | null
          payment_log?: Json | null
          payment_method?: Database["public"]["Enums"]["payment_method"] | null
          pix_copy_paste?: string | null
          pix_qr_code?: string | null
          product_id?: string | null
          status?: Database["public"]["Enums"]["charge_status"]
          student_id?: string
          subscription_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "charges_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "charges_enrollment_id_fkey"
            columns: ["enrollment_id"]
            isOneToOne: false
            referencedRelation: "enrollments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "charges_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "student_financial_status"
            referencedColumns: ["student_id"]
          },
          {
            foreignKeyName: "charges_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "charges_subscription_id_fkey"
            columns: ["subscription_id"]
            isOneToOne: false
            referencedRelation: "subscriptions"
            referencedColumns: ["id"]
          },
        ]
      }
      class_enrollments: {
        Row: {
          academia_id: string
          active: boolean
          class_id: string
          created_at: string
          id: string
          student_id: string
        }
        Insert: {
          academia_id?: string
          active?: boolean
          class_id: string
          created_at?: string
          id?: string
          student_id: string
        }
        Update: {
          academia_id?: string
          active?: boolean
          class_id?: string
          created_at?: string
          id?: string
          student_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "class_enrollments_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "classes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "class_enrollments_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "student_financial_status"
            referencedColumns: ["student_id"]
          },
          {
            foreignKeyName: "class_enrollments_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      classes: {
        Row: {
          academia_id: string
          active: boolean
          age_group: string | null
          created_at: string
          end_time: string | null
          id: string
          name: string
          start_time: string
          teacher_id: string | null
          updated_at: string
          weekdays: number[]
        }
        Insert: {
          academia_id?: string
          active?: boolean
          age_group?: string | null
          created_at?: string
          end_time?: string | null
          id?: string
          name: string
          start_time: string
          teacher_id?: string | null
          updated_at?: string
          weekdays?: number[]
        }
        Update: {
          academia_id?: string
          active?: boolean
          age_group?: string | null
          created_at?: string
          end_time?: string | null
          id?: string
          name?: string
          start_time?: string
          teacher_id?: string | null
          updated_at?: string
          weekdays?: number[]
        }
        Relationships: [
          {
            foreignKeyName: "classes_teacher_id_fkey"
            columns: ["teacher_id"]
            isOneToOne: false
            referencedRelation: "teachers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "classes_teacher_id_fkey"
            columns: ["teacher_id"]
            isOneToOne: false
            referencedRelation: "teachers_directory"
            referencedColumns: ["id"]
          },
        ]
      }
      contract_acceptances: {
        Row: {
          academia_id: string
          accepted_at: string
          accepted_by_user_id: string | null
          accepted_name: string | null
          contract_id: string
          enrollment_id: string | null
          id: string
          ip_address: string | null
          student_id: string
          user_agent: string | null
        }
        Insert: {
          academia_id?: string
          accepted_at?: string
          accepted_by_user_id?: string | null
          accepted_name?: string | null
          contract_id: string
          enrollment_id?: string | null
          id?: string
          ip_address?: string | null
          student_id: string
          user_agent?: string | null
        }
        Update: {
          academia_id?: string
          accepted_at?: string
          accepted_by_user_id?: string | null
          accepted_name?: string | null
          contract_id?: string
          enrollment_id?: string | null
          id?: string
          ip_address?: string | null
          student_id?: string
          user_agent?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "contract_acceptances_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contract_acceptances_enrollment_id_fkey"
            columns: ["enrollment_id"]
            isOneToOne: false
            referencedRelation: "enrollments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contract_acceptances_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "student_financial_status"
            referencedColumns: ["student_id"]
          },
          {
            foreignKeyName: "contract_acceptances_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      contracts: {
        Row: {
          academia_id: string
          active: boolean
          body: string
          created_at: string
          id: string
          title: string
          version: string
        }
        Insert: {
          academia_id?: string
          active?: boolean
          body: string
          created_at?: string
          id?: string
          title: string
          version?: string
        }
        Update: {
          academia_id?: string
          active?: boolean
          body?: string
          created_at?: string
          id?: string
          title?: string
          version?: string
        }
        Relationships: []
      }
      enrollments: {
        Row: {
          academia_id: string
          created_at: string
          cycle: Database["public"]["Enums"]["billing_cycle"]
          due_day: number
          end_date: string | null
          first_due_date: string | null
          pix_automatic_authorization_id: string | null
          cartao_id: string | null
          pix_automatic_status: string | null
          id: string
          monthly_amount: number
          payer_guardian_id: string | null
          payment_method: Database["public"]["Enums"]["payment_method"] | null
          plan_id: string
          signup_fee: number
          start_date: string
          status: Database["public"]["Enums"]["enrollment_status"]
          student_id: string
          updated_at: string
        }
        Insert: {
          academia_id?: string
          created_at?: string
          cycle?: Database["public"]["Enums"]["billing_cycle"]
          due_day: number
          end_date?: string | null
          first_due_date?: string | null
          pix_automatic_authorization_id?: string | null
          cartao_id?: string | null
          pix_automatic_status?: string | null
          id?: string
          monthly_amount?: number
          payer_guardian_id?: string | null
          payment_method?: Database["public"]["Enums"]["payment_method"] | null
          plan_id: string
          signup_fee?: number
          start_date?: string
          status?: Database["public"]["Enums"]["enrollment_status"]
          student_id: string
          updated_at?: string
        }
        Update: {
          academia_id?: string
          created_at?: string
          cycle?: Database["public"]["Enums"]["billing_cycle"]
          due_day?: number
          end_date?: string | null
          first_due_date?: string | null
          pix_automatic_authorization_id?: string | null
          cartao_id?: string | null
          pix_automatic_status?: string | null
          id?: string
          monthly_amount?: number
          payer_guardian_id?: string | null
          payment_method?: Database["public"]["Enums"]["payment_method"] | null
          plan_id?: string
          signup_fee?: number
          start_date?: string
          status?: Database["public"]["Enums"]["enrollment_status"]
          student_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "enrollments_payer_guardian_id_fkey"
            columns: ["payer_guardian_id"]
            isOneToOne: false
            referencedRelation: "guardians"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "enrollments_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "enrollments_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "student_financial_status"
            referencedColumns: ["student_id"]
          },
          {
            foreignKeyName: "enrollments_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      facial_attempts_logs: {
        Row: {
          academia_id: string
          created_at: string | null
          face_count: number | null
          id: string
          inference_duration_ms: number | null
          result: string
          similarity_score: number | null
          student_id: string | null
          terminal_id: string | null
        }
        Insert: {
          academia_id?: string
          created_at?: string | null
          face_count?: number | null
          id?: string
          inference_duration_ms?: number | null
          result: string
          similarity_score?: number | null
          student_id?: string | null
          terminal_id?: string | null
        }
        Update: {
          academia_id?: string
          created_at?: string | null
          face_count?: number | null
          id?: string
          inference_duration_ms?: number | null
          result?: string
          similarity_score?: number | null
          student_id?: string | null
          terminal_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "facial_attempts_logs_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "student_financial_status"
            referencedColumns: ["student_id"]
          },
          {
            foreignKeyName: "facial_attempts_logs_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      facial_consents: {
        Row: {
          academia_id: string
          consent_given: boolean
          created_at: string
          guardian_id: string | null
          id: string
          ip_address: string | null
          purpose: string | null
          student_id: string
          term_version: string
          user_agent: string | null
        }
        Insert: {
          academia_id?: string
          consent_given?: boolean
          created_at?: string
          guardian_id?: string | null
          id?: string
          ip_address?: string | null
          purpose?: string | null
          student_id: string
          term_version: string
          user_agent?: string | null
        }
        Update: {
          academia_id?: string
          consent_given?: boolean
          created_at?: string
          guardian_id?: string | null
          id?: string
          ip_address?: string | null
          purpose?: string | null
          student_id?: string
          term_version?: string
          user_agent?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "facial_consents_guardian_id_fkey"
            columns: ["guardian_id"]
            isOneToOne: false
            referencedRelation: "guardians"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "facial_consents_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "student_financial_status"
            referencedColumns: ["student_id"]
          },
          {
            foreignKeyName: "facial_consents_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      facial_events: {
        Row: {
          academia_id: string
          confidence: number | null
          device_label: string | null
          id: string
          occurred_at: string
          recognized: boolean
          student_id: string | null
        }
        Insert: {
          academia_id?: string
          confidence?: number | null
          device_label?: string | null
          id?: string
          occurred_at?: string
          recognized?: boolean
          student_id?: string | null
        }
        Update: {
          academia_id?: string
          confidence?: number | null
          device_label?: string | null
          id?: string
          occurred_at?: string
          recognized?: boolean
          student_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "facial_events_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "student_financial_status"
            referencedColumns: ["student_id"]
          },
          {
            foreignKeyName: "facial_events_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      facial_profiles: {
        Row: {
          academia_id: string
          active: boolean
          algorithm_version: string | null
          consent_at: string | null
          consent_given: boolean
          created_at: string
          engine: string
          descriptor: Json | null
          id: string
          photo_url: string | null
          quality_score: number | null
          rostos: number
          status: string | null
          student_id: string
          updated_at: string
        }
        Insert: {
          academia_id?: string
          active?: boolean
          algorithm_version?: string | null
          consent_at?: string | null
          consent_given?: boolean
          created_at?: string
          descriptor?: Json | null
          engine?: string
          id?: string
          photo_url?: string | null
          quality_score?: number | null
          rostos?: number
          status?: string | null
          student_id: string
          updated_at?: string
        }
        Update: {
          academia_id?: string
          active?: boolean
          algorithm_version?: string | null
          consent_at?: string | null
          consent_given?: boolean
          created_at?: string
          descriptor?: Json | null
          engine?: string
          id?: string
          photo_url?: string | null
          quality_score?: number | null
          rostos?: number
          status?: string | null
          student_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "facial_profiles_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: true
            referencedRelation: "student_financial_status"
            referencedColumns: ["student_id"]
          },
          {
            foreignKeyName: "facial_profiles_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: true
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      family_relationships: {
        Row: {
          academia_id: string
          child_person_id: string
          created_at: string
          id: string
          parent_person_id: string
          relationship_type: string
        }
        Insert: {
          academia_id?: string
          child_person_id: string
          created_at?: string
          id?: string
          parent_person_id: string
          relationship_type?: string
        }
        Update: {
          academia_id?: string
          child_person_id?: string
          created_at?: string
          id?: string
          parent_person_id?: string
          relationship_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "family_relationships_child_person_id_fkey"
            columns: ["child_person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "family_relationships_parent_person_id_fkey"
            columns: ["parent_person_id"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
        ]
      }
      graduations: {
        Row: {
          academia_id: string
          awarded_by: string | null
          belt: Database["public"]["Enums"]["belt_color"]
          created_at: string
          degree: number
          graduated_on: string
          id: string
          notes: string | null
          student_id: string
        }
        Insert: {
          academia_id?: string
          awarded_by?: string | null
          belt: Database["public"]["Enums"]["belt_color"]
          created_at?: string
          degree?: number
          graduated_on?: string
          id?: string
          notes?: string | null
          student_id: string
        }
        Update: {
          academia_id?: string
          awarded_by?: string | null
          belt?: Database["public"]["Enums"]["belt_color"]
          created_at?: string
          degree?: number
          graduated_on?: string
          id?: string
          notes?: string | null
          student_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "graduations_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "student_financial_status"
            referencedColumns: ["student_id"]
          },
          {
            foreignKeyName: "graduations_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      guardian_students: {
        Row: {
          academia_id: string
          created_at: string
          guardian_id: string
          id: string
          is_payer: boolean
          relationship: string | null
          student_id: string
        }
        Insert: {
          academia_id?: string
          created_at?: string
          guardian_id: string
          id?: string
          is_payer?: boolean
          relationship?: string | null
          student_id: string
        }
        Update: {
          academia_id?: string
          created_at?: string
          guardian_id?: string
          id?: string
          is_payer?: boolean
          relationship?: string | null
          student_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "guardian_students_guardian_id_fkey"
            columns: ["guardian_id"]
            isOneToOne: false
            referencedRelation: "guardians"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "guardian_students_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "student_financial_status"
            referencedColumns: ["student_id"]
          },
          {
            foreignKeyName: "guardian_students_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      guardians: {
        Row: {
          academia_id: string
          address: string | null
          asaas_customer_id: string | null
          birth_date: string | null
          cpf: string | null
          created_at: string
          email: string | null
          full_name: string
          id: string
          people_id: string
          phone: string | null
          updated_at: string
          user_id: string | null
        }
        Insert: {
          academia_id?: string
          address?: string | null
          asaas_customer_id?: string | null
          birth_date?: string | null
          cpf?: string | null
          created_at?: string
          email?: string | null
          full_name: string
          id?: string
          people_id: string
          phone?: string | null
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          academia_id?: string
          address?: string | null
          asaas_customer_id?: string | null
          birth_date?: string | null
          cpf?: string | null
          created_at?: string
          email?: string | null
          full_name?: string
          id?: string
          people_id?: string
          phone?: string | null
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "guardians_people_id_fkey"
            columns: ["people_id"]
            isOneToOne: true
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
        ]
      }
      identity_resolution_logs: {
        Row: {
          academia_id: string
          admin_user_id: string
          created_at: string | null
          decision: string
          id: string
          people_id_new: string | null
          people_id_old: string | null
          reason: string | null
          student_id: string
        }
        Insert: {
          academia_id?: string
          admin_user_id: string
          created_at?: string | null
          decision: string
          id?: string
          people_id_new?: string | null
          people_id_old?: string | null
          reason?: string | null
          student_id: string
        }
        Update: {
          academia_id?: string
          admin_user_id?: string
          created_at?: string | null
          decision?: string
          id?: string
          people_id_new?: string | null
          people_id_old?: string | null
          reason?: string | null
          student_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "identity_resolution_logs_people_id_new_fkey"
            columns: ["people_id_new"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "identity_resolution_logs_people_id_old_fkey"
            columns: ["people_id_old"]
            isOneToOne: false
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "identity_resolution_logs_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "student_financial_status"
            referencedColumns: ["student_id"]
          },
          {
            foreignKeyName: "identity_resolution_logs_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      matricula_travas: {
        Row: {
          academia_id: string
          destravada_em: string | null
          destravada_por: string | null
          enrollment_id: string
          id: string
          motivo: string | null
          student_id: string
          travada_em: string
          travada_por: string | null
          vencidas: string
        }
        Insert: {
          academia_id?: string
          destravada_em?: string | null
          destravada_por?: string | null
          enrollment_id: string
          id?: string
          motivo?: string | null
          student_id: string
          travada_em?: string
          travada_por?: string | null
          vencidas?: string
        }
        Update: {
          academia_id?: string
          destravada_em?: string | null
          destravada_por?: string | null
          enrollment_id?: string
          id?: string
          motivo?: string | null
          student_id?: string
          travada_em?: string
          travada_por?: string | null
          vencidas?: string
        }
        Relationships: []
      }
      graduation_rules: {
        Row: {
          academia_id: string
          aulas_para_proxima: number
          belt: Database["public"]["Enums"]["belt_color"]
          meses_minimos: number
          updated_at: string
        }
        Insert: {
          academia_id?: string
          aulas_para_proxima?: number
          belt: Database["public"]["Enums"]["belt_color"]
          meses_minimos?: number
          updated_at?: string
        }
        Update: {
          academia_id?: string
          aulas_para_proxima?: number
          belt?: Database["public"]["Enums"]["belt_color"]
          meses_minimos?: number
          updated_at?: string
        }
        Relationships: []
      }
      products: {
        Row: {
          academia_id: string
          active: boolean
          amount: number
          created_at: string
          description: string | null
          id: string
          name: string
          updated_at: string
        }
        Insert: {
          academia_id?: string
          active?: boolean
          amount: number
          created_at?: string
          description?: string | null
          id?: string
          name: string
          updated_at?: string
        }
        Update: {
          academia_id?: string
          active?: boolean
          amount?: number
          created_at?: string
          description?: string | null
          id?: string
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
      recado_alunos: {
        Row: {
          academia_id: string
          recado_id: string
          student_id: string
        }
        Insert: {
          academia_id?: string
          recado_id: string
          student_id: string
        }
        Update: {
          academia_id?: string
          recado_id?: string
          student_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "recado_alunos_recado_id_fkey"
            columns: ["recado_id"]
            isOneToOne: false
            referencedRelation: "recados"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recado_alunos_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      recado_leituras: {
        Row: {
          academia_id: string
          lida_em: string
          recado_id: string
          user_id: string
        }
        Insert: {
          academia_id?: string
          lida_em?: string
          recado_id: string
          user_id: string
        }
        Update: {
          academia_id?: string
          lida_em?: string
          recado_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "recado_leituras_recado_id_fkey"
            columns: ["recado_id"]
            isOneToOne: false
            referencedRelation: "recados"
            referencedColumns: ["id"]
          },
        ]
      }
      recados: {
        Row: {
          academia_id: string
          ativo: boolean
          created_at: string
          created_by: string | null
          escopo: string
          fim: string
          id: string
          inicio: string
          mensagem: string
          titulo: string
          uma_vez: boolean
          updated_at: string
        }
        Insert: {
          academia_id?: string
          ativo?: boolean
          created_at?: string
          created_by?: string | null
          escopo: string
          fim: string
          id?: string
          inicio?: string
          mensagem: string
          titulo: string
          uma_vez?: boolean
          updated_at?: string
        }
        Update: {
          academia_id?: string
          ativo?: boolean
          created_at?: string
          created_by?: string | null
          escopo?: string
          fim?: string
          id?: string
          inicio?: string
          mensagem?: string
          titulo?: string
          uma_vez?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      cartoes_salvos: {
        Row: {
          academia_id: string
          asaas_customer_id: string
          autorizado_em: string
          brand: string | null
          id: string
          last4: string | null
          motivo_recusa: string | null
          remote_ip: string | null
          status: string
          token: string
          updated_at: string
        }
        Insert: {
          academia_id?: string
          asaas_customer_id: string
          autorizado_em?: string
          brand?: string | null
          id?: string
          last4?: string | null
          motivo_recusa?: string | null
          remote_ip?: string | null
          status?: string
          token: string
          updated_at?: string
        }
        Update: {
          academia_id?: string
          asaas_customer_id?: string
          autorizado_em?: string
          brand?: string | null
          id?: string
          last4?: string | null
          motivo_recusa?: string | null
          remote_ip?: string | null
          status?: string
          token?: string
          updated_at?: string
        }
        Relationships: []
      }
      cupons: {
        Row: {
          academia_id: string
          ativo: boolean
          codigo: string
          created_at: string
          descricao: string | null
          id: string
          limite_usos: number | null
          max_usos_por_cpf: number
          tipo: string
          updated_at: string
          usos: number
          validade_ate: string | null
          valor: number
        }
        Insert: {
          academia_id?: string
          ativo?: boolean
          codigo: string
          created_at?: string
          descricao?: string | null
          id?: string
          limite_usos?: number | null
          max_usos_por_cpf?: number
          tipo: string
          updated_at?: string
          usos?: number
          validade_ate?: string | null
          valor: number
        }
        Update: {
          academia_id?: string
          ativo?: boolean
          codigo?: string
          created_at?: string
          descricao?: string | null
          id?: string
          limite_usos?: number | null
          max_usos_por_cpf?: number
          tipo?: string
          updated_at?: string
          usos?: number
          validade_ate?: string | null
          valor?: number
        }
        Relationships: []
      }
      cupom_usos: {
        Row: {
          academia_id: string
          cpf: string
          created_at: string
          cupom_id: string
          enrollment_id: string | null
          id: string
          uso_numero: number
          valor_desconto: number
        }
        Insert: {
          academia_id?: string
          cpf: string
          created_at?: string
          cupom_id: string
          enrollment_id?: string | null
          id?: string
          uso_numero?: number
          valor_desconto: number
        }
        Update: {
          academia_id?: string
          cpf?: string
          created_at?: string
          cupom_id?: string
          enrollment_id?: string | null
          id?: string
          uso_numero?: number
          valor_desconto?: number
        }
        Relationships: []
      }
      aulas_experimentais: {
        Row: {
          academia_id: string
          aluno_nome: string
          class_id: string
          consentimento_em: string
          contato_nome: string
          created_at: string
          data: string
          email: string | null
          id: string
          idade: number | null
          para_kids: boolean
          status: string
          telefone: string
          updated_at: string
        }
        Insert: {
          academia_id?: string
          aluno_nome: string
          class_id: string
          consentimento_em?: string
          contato_nome: string
          created_at?: string
          data: string
          email?: string | null
          id?: string
          idade?: number | null
          para_kids?: boolean
          status?: string
          telefone: string
          updated_at?: string
        }
        Update: {
          academia_id?: string
          aluno_nome?: string
          class_id?: string
          consentimento_em?: string
          contato_nome?: string
          created_at?: string
          data?: string
          email?: string | null
          id?: string
          idade?: number | null
          para_kids?: boolean
          status?: string
          telefone?: string
          updated_at?: string
        }
        Relationships: []
      }
      leads: {
        Row: {
          academia_id: string
          created_at: string
          detalhe: string | null
          email: string | null
          enrollment_id: string | null
          experimental_id: string | null
          id: string
          nome: string
          observacao: string | null
          origem: string
          status: string
          telefone: string | null
          updated_at: string
        }
        Insert: {
          academia_id?: string
          created_at?: string
          detalhe?: string | null
          email?: string | null
          enrollment_id?: string | null
          experimental_id?: string | null
          id?: string
          nome: string
          observacao?: string | null
          origem: string
          status?: string
          telefone?: string | null
          updated_at?: string
        }
        Update: {
          academia_id?: string
          created_at?: string
          detalhe?: string | null
          email?: string | null
          enrollment_id?: string | null
          experimental_id?: string | null
          id?: string
          nome?: string
          observacao?: string | null
          origem?: string
          status?: string
          telefone?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      pagamentos_agrupados: {
        Row: {
          academia_id: string
          asaas_payment_id: string | null
          created_at: string
          created_by: string
          id: string
          invoice_url: string | null
          observacao: string | null
          paid_at: string | null
          pix_copy_paste: string | null
          pix_qr_code: string | null
          status: string
          updated_at: string
          valor_total: number
          vence_em: string
        }
        Insert: {
          academia_id?: string
          asaas_payment_id?: string | null
          created_at?: string
          created_by: string
          id?: string
          invoice_url?: string | null
          observacao?: string | null
          paid_at?: string | null
          pix_copy_paste?: string | null
          pix_qr_code?: string | null
          status?: string
          updated_at?: string
          valor_total: number
          vence_em: string
        }
        Update: {
          academia_id?: string
          asaas_payment_id?: string | null
          created_at?: string
          created_by?: string
          id?: string
          invoice_url?: string | null
          observacao?: string | null
          paid_at?: string | null
          pix_copy_paste?: string | null
          pix_qr_code?: string | null
          status?: string
          updated_at?: string
          valor_total?: number
          vence_em?: string
        }
        Relationships: []
      }
      pagamentos_agrupados_itens: {
        Row: {
          academia_id: string
          ativo: boolean
          charge_id: string
          grupo_id: string
          id: string
          valor: number
        }
        Insert: {
          academia_id?: string
          ativo?: boolean
          charge_id: string
          grupo_id: string
          id?: string
          valor: number
        }
        Update: {
          academia_id?: string
          ativo?: boolean
          charge_id?: string
          grupo_id?: string
          id?: string
          valor?: number
        }
        Relationships: [
          {
            foreignKeyName: "pagamentos_agrupados_itens_grupo_id_fkey"
            columns: ["grupo_id"]
            isOneToOne: false
            referencedRelation: "pagamentos_agrupados"
            referencedColumns: ["id"]
          },
        ]
      }
      anuncios: {
        Row: {
          academia_id: string
          ativo: boolean
          created_at: string
          created_by: string | null
          fim: string | null
          id: string
          formato: string
          imagem_celular_data: string | null
          imagem_data: string | null
          tem_imagem_celular: boolean
          inicio: string | null
          link_url: string | null
          midia_data: string | null
          midia_tipo: string | null
          tem_midia: boolean
          ordem: number
          publico: string
          rotulo_link: string | null
          tem_imagem: boolean
          texto: string
          titulo: string
          updated_at: string
        }
        Insert: {
          academia_id?: string
          ativo?: boolean
          created_at?: string
          created_by?: string | null
          fim?: string | null
          id?: string
          formato?: string
          imagem_celular_data?: string | null
          imagem_data?: string | null
          inicio?: string | null
          link_url?: string | null
          midia_data?: string | null
          midia_tipo?: string | null
          ordem?: number
          publico?: string
          rotulo_link?: string | null
          texto: string
          titulo: string
          updated_at?: string
        }
        Update: {
          academia_id?: string
          ativo?: boolean
          created_at?: string
          created_by?: string | null
          fim?: string | null
          id?: string
          formato?: string
          imagem_celular_data?: string | null
          imagem_data?: string | null
          inicio?: string | null
          link_url?: string | null
          midia_data?: string | null
          midia_tipo?: string | null
          ordem?: number
          publico?: string
          rotulo_link?: string | null
          texto?: string
          titulo?: string
          updated_at?: string
        }
        Relationships: []
      }
      notificacoes: {
        Row: {
          academia_id: string
          assunto: string | null
          canal: string
          charge_id: string | null
          chave: string
          created_at: string
          destinatario_tipo: string
          destino: string | null
          enviado_em: string | null
          enviar_apos: string
          erro: string | null
          expira_em: string
          guardian_id: string | null
          id: string
          id_externo: string | null
          lida_em: string | null
          status: string
          student_id: string | null
          teacher_id: string | null
          template_key: string
          tentativas: number
          texto: string
          tipo: string
          updated_at: string
          variaveis: Json
        }
        Insert: {
          academia_id?: string
          assunto?: string | null
          canal: string
          charge_id?: string | null
          chave: string
          created_at?: string
          destinatario_tipo: string
          destino?: string | null
          enviado_em?: string | null
          enviar_apos?: string
          erro?: string | null
          expira_em: string
          guardian_id?: string | null
          id?: string
          id_externo?: string | null
          lida_em?: string | null
          status?: string
          student_id?: string | null
          teacher_id?: string | null
          template_key: string
          tentativas?: number
          texto: string
          tipo: string
          updated_at?: string
          variaveis?: Json
        }
        Update: {
          academia_id?: string
          assunto?: string | null
          canal?: string
          charge_id?: string | null
          chave?: string
          created_at?: string
          destinatario_tipo?: string
          destino?: string | null
          enviado_em?: string | null
          enviar_apos?: string
          erro?: string | null
          expira_em?: string
          guardian_id?: string | null
          id?: string
          id_externo?: string | null
          lida_em?: string | null
          status?: string
          student_id?: string | null
          teacher_id?: string | null
          template_key?: string
          tentativas?: number
          texto?: string
          tipo?: string
          updated_at?: string
          variaveis?: Json
        }
        Relationships: [
          {
            foreignKeyName: "notificacoes_charge_id_fkey"
            columns: ["charge_id"]
            isOneToOne: false
            referencedRelation: "charges"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notificacoes_guardian_id_fkey"
            columns: ["guardian_id"]
            isOneToOne: false
            referencedRelation: "guardians"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notificacoes_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notificacoes_teacher_id_fkey"
            columns: ["teacher_id"]
            isOneToOne: false
            referencedRelation: "teachers"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_events: {
        Row: {
          academia_id: string
          asaas_event: string
          asaas_event_id: string | null
          charge_id: string | null
          error_message: string | null
          id: string
          payload: Json
          processed_at: string | null
          received_at: string
          status: string | null
        }
        Insert: {
          academia_id?: string
          asaas_event: string
          asaas_event_id?: string | null
          charge_id?: string | null
          error_message?: string | null
          id?: string
          payload?: Json
          processed_at?: string | null
          received_at?: string
          status?: string | null
        }
        Update: {
          academia_id?: string
          asaas_event?: string
          asaas_event_id?: string | null
          charge_id?: string | null
          error_message?: string | null
          id?: string
          payload?: Json
          processed_at?: string | null
          received_at?: string
          status?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "payment_events_charge_id_fkey"
            columns: ["charge_id"]
            isOneToOne: false
            referencedRelation: "charges"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_settings: {
        Row: {
          academia_id: string
          daily_interest_percent: number
          id: boolean
          late_fee_percent: number
          signup_fee: number
          signup_fee_grace_days: number
          updated_at: string
        }
        Insert: {
          academia_id?: string
          daily_interest_percent?: number
          id?: boolean
          late_fee_percent?: number
          signup_fee?: number
          signup_fee_grace_days?: number
          updated_at?: string
        }
        Update: {
          academia_id?: string
          daily_interest_percent?: number
          id?: boolean
          late_fee_percent?: number
          signup_fee?: number
          signup_fee_grace_days?: number
          updated_at?: string
        }
        Relationships: []
      }
      people: {
        Row: {
          academia_id: string
          birth_date: string | null
          cpf: string | null
          created_at: string
          email: string | null
          full_name: string
          id: string
          metadata: Json | null
          phone: string | null
          updated_at: string
          user_id: string | null
        }
        Insert: {
          academia_id?: string
          birth_date?: string | null
          cpf?: string | null
          created_at?: string
          email?: string | null
          full_name: string
          id?: string
          metadata?: Json | null
          phone?: string | null
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          academia_id?: string
          birth_date?: string | null
          cpf?: string | null
          created_at?: string
          email?: string | null
          full_name?: string
          id?: string
          metadata?: Json | null
          phone?: string | null
          updated_at?: string
          user_id?: string | null
        }
        Relationships: []
      }
      plan_prices: {
        Row: {
          academia_id: string
          active: boolean
          cycle: Database["public"]["Enums"]["billing_cycle"]
          id: string
          monthly_amount: number
          months: number
          plan_id: string
          total_amount: number
        }
        Insert: {
          academia_id?: string
          active?: boolean
          cycle: Database["public"]["Enums"]["billing_cycle"]
          id?: string
          monthly_amount: number
          months: number
          plan_id: string
          total_amount: number
        }
        Update: {
          academia_id?: string
          active?: boolean
          cycle?: Database["public"]["Enums"]["billing_cycle"]
          id?: string
          monthly_amount?: number
          months?: number
          plan_id?: string
          total_amount?: number
        }
        Relationships: [
          {
            foreignKeyName: "plan_prices_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "plans"
            referencedColumns: ["id"]
          },
        ]
      }
      plans: {
        Row: {
          academia_id: string
          active: boolean
          code: string
          created_at: string
          description: string | null
          features: string[]
          id: string
          name: string
          sort_order: number
          unlimited: boolean
          updated_at: string
          weekly_frequency: number | null
        }
        Insert: {
          academia_id?: string
          active?: boolean
          code: string
          created_at?: string
          description?: string | null
          features?: string[]
          id?: string
          name: string
          sort_order?: number
          unlimited?: boolean
          updated_at?: string
          weekly_frequency?: number | null
        }
        Update: {
          academia_id?: string
          active?: boolean
          code?: string
          created_at?: string
          description?: string | null
          features?: string[]
          id?: string
          name?: string
          sort_order?: number
          unlimited?: boolean
          updated_at?: string
          weekly_frequency?: number | null
        }
        Relationships: []
      }
      profiles: {
        Row: {
          academia_id: string
          avatar_url: string | null
          birth_date: string | null
          cpf: string | null
          created_at: string
          email: string | null
          full_name: string
          id: string
          must_change_password: boolean
          phone: string | null
          updated_at: string
        }
        Insert: {
          academia_id?: string
          avatar_url?: string | null
          birth_date?: string | null
          cpf?: string | null
          created_at?: string
          email?: string | null
          full_name?: string
          id: string
          must_change_password?: boolean
          phone?: string | null
          updated_at?: string
        }
        Update: {
          academia_id?: string
          avatar_url?: string | null
          birth_date?: string | null
          cpf?: string | null
          created_at?: string
          email?: string | null
          full_name?: string
          id?: string
          must_change_password?: boolean
          phone?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      students: {
        Row: {
          academia_id: string
          address: string | null
          asaas_customer_id: string | null
          belt: Database["public"]["Enums"]["belt_color"]
          birth_date: string
          cpf: string | null
          created_at: string
          degree: number
          email: string | null
          full_name: string
          id: string
          is_minor: boolean
          notes: string | null
          people_id: string
          phone: string | null
          ranking_visivel: boolean
          photo_url: string | null
          status: Database["public"]["Enums"]["student_status"]
          updated_at: string
          user_id: string | null
        }
        Insert: {
          academia_id?: string
          address?: string | null
          asaas_customer_id?: string | null
          belt?: Database["public"]["Enums"]["belt_color"]
          birth_date: string
          cpf?: string | null
          created_at?: string
          degree?: number
          email?: string | null
          full_name: string
          id?: string
          is_minor?: boolean
          notes?: string | null
          people_id: string
          phone?: string | null
          ranking_visivel?: boolean
          photo_url?: string | null
          status?: Database["public"]["Enums"]["student_status"]
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          academia_id?: string
          address?: string | null
          asaas_customer_id?: string | null
          belt?: Database["public"]["Enums"]["belt_color"]
          birth_date?: string
          cpf?: string | null
          created_at?: string
          degree?: number
          email?: string | null
          full_name?: string
          id?: string
          is_minor?: boolean
          notes?: string | null
          people_id?: string
          phone?: string | null
          ranking_visivel?: boolean
          photo_url?: string | null
          status?: Database["public"]["Enums"]["student_status"]
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "students_people_id_fkey"
            columns: ["people_id"]
            isOneToOne: true
            referencedRelation: "people"
            referencedColumns: ["id"]
          },
        ]
      }
      subscriptions: {
        Row: {
          academia_id: string
          asaas_subscription_id: string | null
          created_at: string
          cycle: Database["public"]["Enums"]["billing_cycle"]
          enrollment_id: string
          id: string
          next_due_date: string | null
          payment_method: Database["public"]["Enums"]["payment_method"] | null
          status: string
          updated_at: string
          value: number
        }
        Insert: {
          academia_id?: string
          asaas_subscription_id?: string | null
          created_at?: string
          cycle: Database["public"]["Enums"]["billing_cycle"]
          enrollment_id: string
          id?: string
          next_due_date?: string | null
          payment_method?: Database["public"]["Enums"]["payment_method"] | null
          status?: string
          updated_at?: string
          value: number
        }
        Update: {
          academia_id?: string
          asaas_subscription_id?: string | null
          created_at?: string
          cycle?: Database["public"]["Enums"]["billing_cycle"]
          enrollment_id?: string
          id?: string
          next_due_date?: string | null
          payment_method?: Database["public"]["Enums"]["payment_method"] | null
          status?: string
          updated_at?: string
          value?: number
        }
        Relationships: [
          {
            foreignKeyName: "subscriptions_enrollment_id_fkey"
            columns: ["enrollment_id"]
            isOneToOne: false
            referencedRelation: "enrollments"
            referencedColumns: ["id"]
          },
        ]
      }
      suspensions: {
        Row: {
          academia_id: string
          created_at: string
          created_by: string | null
          id: string
          reason: string | null
          return_date: string | null
          start_date: string
          student_id: string
        }
        Insert: {
          academia_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          reason?: string | null
          return_date?: string | null
          start_date: string
          student_id: string
        }
        Update: {
          academia_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          reason?: string | null
          return_date?: string | null
          start_date?: string
          student_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "suspensions_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "student_financial_status"
            referencedColumns: ["student_id"]
          },
          {
            foreignKeyName: "suspensions_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      teachers: {
        Row: {
          academia_id: string
          active: boolean
          belt: Database["public"]["Enums"]["belt_color"] | null
          created_at: string
          email: string | null
          full_name: string
          id: string
          phone: string | null
          updated_at: string
          user_id: string | null
        }
        Insert: {
          academia_id?: string
          active?: boolean
          belt?: Database["public"]["Enums"]["belt_color"] | null
          created_at?: string
          email?: string | null
          full_name: string
          id?: string
          phone?: string | null
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          academia_id?: string
          active?: boolean
          belt?: Database["public"]["Enums"]["belt_color"] | null
          created_at?: string
          email?: string | null
          full_name?: string
          id?: string
          phone?: string | null
          updated_at?: string
          user_id?: string | null
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      whatsapp_logs: {
        Row: {
          academia_id: string
          id: string
          message: string | null
          phone: string | null
          sent_at: string
          sent_by: string | null
          student_id: string | null
          template_key: string | null
        }
        Insert: {
          academia_id?: string
          id?: string
          message?: string | null
          phone?: string | null
          sent_at?: string
          sent_by?: string | null
          student_id?: string | null
          template_key?: string | null
        }
        Update: {
          academia_id?: string
          id?: string
          message?: string | null
          phone?: string | null
          sent_at?: string
          sent_by?: string | null
          student_id?: string | null
          template_key?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_logs_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "student_financial_status"
            referencedColumns: ["student_id"]
          },
          {
            foreignKeyName: "whatsapp_logs_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      whatsapp_templates: {
        Row: {
          academia_id: string
          active: boolean
          body: string
          created_at: string
          id: string
          key: string
          name: string
          updated_at: string
        }
        Insert: {
          academia_id?: string
          active?: boolean
          body: string
          created_at?: string
          id?: string
          key: string
          name: string
          updated_at?: string
        }
        Update: {
          academia_id?: string
          active?: boolean
          body?: string
          created_at?: string
          id?: string
          key?: string
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
      academias: {
        Row: { id: string; nome: string; slug: string; status: string; trial_ate: string | null; criada_em: string; inadimplente_desde: string | null; logo_url: string | null; cor_primaria: string | null; whatsapp: string | null; endereco: string | null }
        Insert: { id?: string; nome: string; slug: string; status?: string; trial_ate?: string | null; criada_em?: string; inadimplente_desde?: string | null; logo_url?: string | null; cor_primaria?: string | null; whatsapp?: string | null; endereco?: string | null }
        Update: { id?: string; nome?: string; slug?: string; status?: string; trial_ate?: string | null; criada_em?: string; inadimplente_desde?: string | null; logo_url?: string | null; cor_primaria?: string | null; whatsapp?: string | null; endereco?: string | null }
        Relationships: []
      }
      academia_membros: {
        Row: { academia_id: string; user_id: string; criado_em: string }
        Insert: { academia_id: string; user_id: string; criado_em?: string }
        Update: { academia_id?: string; user_id?: string; criado_em?: string }
        Relationships: []
      }
      saas_planos: {
        Row: { codigo: string; nome: string; preco_centavos: number; limite_alunos: number | null; ordem: number; ativo: boolean }
        Insert: { codigo: string; nome: string; preco_centavos: number; limite_alunos?: number | null; ordem?: number; ativo?: boolean }
        Update: { codigo?: string; nome?: string; preco_centavos?: number; limite_alunos?: number | null; ordem?: number; ativo?: boolean }
        Relationships: []
      }
      academia_assinaturas: {
        Row: { academia_id: string; plano_codigo: string | null; asaas_customer_id: string | null; asaas_subscription_id: string | null; proximo_vencimento: string | null; atualizado_em: string }
        Insert: { academia_id: string; plano_codigo?: string | null; asaas_customer_id?: string | null; asaas_subscription_id?: string | null; proximo_vencimento?: string | null; atualizado_em?: string }
        Update: { academia_id?: string; plano_codigo?: string | null; asaas_customer_id?: string | null; asaas_subscription_id?: string | null; proximo_vencimento?: string | null; atualizado_em?: string }
        Relationships: []
      }
      saas_donos: {
        Row: { user_id: string; criado_em: string }
        Insert: { user_id: string; criado_em?: string }
        Update: { user_id?: string; criado_em?: string }
        Relationships: []
      }
    }
    Views: {
      admin_financial_stats: {
        Row: {
          active_students: number | null
          monthly_revenue: number | null
          overdue_students: number | null
          pending_revenue: number | null
          total_overdue_amount: number | null
        }
        Relationships: []
      }
      student_facial_status: {
        Row: {
          active: boolean | null
          algorithm_version: string | null
          consent_at: string | null
          consent_given: boolean | null
          created_at: string | null
          engine: string | null
          id: string | null
          photo_url: string | null
          quality_score: number | null
          rostos: number | null
          status: string | null
          student_id: string | null
          updated_at: string | null
        }
        Insert: {
          active?: boolean | null
          algorithm_version?: string | null
          consent_at?: string | null
          consent_given?: boolean | null
          created_at?: string | null
          engine?: string | null
          id?: string | null
          photo_url?: string | null
          quality_score?: number | null
          rostos?: number | null
          status?: string | null
          student_id?: string | null
          updated_at?: string | null
        }
        Update: {
          active?: boolean | null
          algorithm_version?: string | null
          consent_at?: string | null
          consent_given?: boolean | null
          created_at?: string | null
          engine?: string | null
          id?: string | null
          photo_url?: string | null
          quality_score?: number | null
          rostos?: number | null
          status?: string | null
          student_id?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "facial_profiles_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: true
            referencedRelation: "student_financial_status"
            referencedColumns: ["student_id"]
          },
          {
            foreignKeyName: "facial_profiles_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: true
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      student_financial_status: {
        Row: {
          full_name: string | null
          max_days_late: number | null
          overdue_count: number | null
          status: Database["public"]["Enums"]["student_status"] | null
          student_id: string | null
        }
        Relationships: []
      }
      teachers_directory: {
        Row: {
          active: boolean | null
          belt: Database["public"]["Enums"]["belt_color"] | null
          full_name: string | null
          id: string | null
        }
        Insert: {
          active?: boolean | null
          belt?: Database["public"]["Enums"]["belt_color"] | null
          full_name?: string | null
          id?: string | null
        }
        Update: {
          active?: boolean | null
          belt?: Database["public"]["Enums"]["belt_color"] | null
          full_name?: string | null
          id?: string | null
        }
        Relationships: []
      }
    }
    Functions: {
      admin_exists: { Args: never; Returns: boolean }
      consortium_cotas_aptas: { Args: { p_group: string; p_drawn_at: string; p_ignorar_apuracao?: string }; Returns: string[] }
      admin_list_users: {
        Args: never
        Returns: {
          created_at: string
          email: string
          full_name: string
          roles: Database["public"]["Enums"]["app_role"][]
          user_id: string
        }[]
      }
      can_view_student: { Args: { _student_id: string }; Returns: boolean }
      claim_initial_admin: { Args: { _code: string }; Returns: boolean }
      current_teacher_id: { Args: never; Returns: string }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      identify_person: {
        Args: {
          _cpf?: string
          _email?: string
          _full_name?: string
          _phone?: string
        }
        Returns: string
      }
      is_admin: { Args: never; Returns: boolean }
      is_admin_master: { Args: never; Returns: boolean }
      is_valid_cpf: { Args: { _cpf: string }; Returns: boolean }
      marcar_aviso_lido: { Args: { _id: string }; Returns: undefined }
      set_user_role: {
        Args: {
          _enable: boolean
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
    }
    Enums: {
      app_role: "admin" | "teacher" | "student" | "admin_master"
      attendance_source: "facial" | "manual" | "geo"
      belt_color:
        | "branca"
        | "cinza"
        | "amarela"
        | "laranja"
        | "verde"
        | "azul"
        | "roxa"
        | "marrom"
        | "preta"
        | "coral"
        | "vermelha"
        | "cinza_e_branca"
        | "cinza_e_preta"
        | "amarela_e_branca"
        | "amarela_e_preta"
        | "laranja_e_branca"
        | "laranja_e_preta"
        | "verde_e_branca"
        | "verde_e_preta"
      billing_cycle: "mensal" | "semestral" | "anual"
      charge_status: "pendente" | "pago" | "vencido" | "cancelado" | "estornado"
      enrollment_status:
        | "pendente"
        | "ativa"
        | "suspensa"
        | "cancelada"
        | "encerrada"
      payment_method: "pix" | "cartao_credito"
      student_status:
        | "ativo"
        | "inadimplente"
        | "suspenso"
        | "inativo"
        | "cancelado"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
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
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["admin", "teacher", "student", "admin_master"],
      attendance_source: ["facial", "manual", "geo"],
      belt_color: [
        "branca",
        "cinza",
        "amarela",
        "laranja",
        "verde",
        "azul",
        "roxa",
        "marrom",
        "preta",
        "coral",
        "vermelha",
        "cinza_e_branca",
        "cinza_e_preta",
        "amarela_e_branca",
        "amarela_e_preta",
        "laranja_e_branca",
        "laranja_e_preta",
        "verde_e_branca",
        "verde_e_preta",
      ],
      billing_cycle: ["mensal", "semestral", "anual"],
      charge_status: ["pendente", "pago", "vencido", "cancelado", "estornado"],
      enrollment_status: [
        "pendente",
        "ativa",
        "suspensa",
        "cancelada",
        "encerrada",
      ],
      payment_method: ["pix", "cartao_credito"],
      student_status: [
        "ativo",
        "inadimplente",
        "suspenso",
        "inativo",
        "cancelado",
      ],
    },
  },
} as const
