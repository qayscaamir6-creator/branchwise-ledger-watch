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
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      account_presence: {
        Row: {
          branch_id: string
          last_seen_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          branch_id: string
          last_seen_at?: string
          user_id: string
        }
        Update: {
          branch_id?: string
          last_seen_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "account_presence_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "account_presence_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      accounting_entries: {
        Row: {
          branch_id: string
          category_amounts: NonNullable<Json>
          created_at: string
          entry_date: string
          expense: number
          id: string
          income: number
          notes: string
          shift: string | null
          submitted_by: string
          voice_note_duration_sec: number | null
          voice_note_path: string | null
        }
        ComputedFields: never
        Insert: {
          branch_id: string
          category_amounts?: NonNullable<Json>
          created_at?: string
          entry_date?: string
          expense?: number
          id?: string
          income?: number
          notes?: string
          shift?: string | null
          submitted_by: string
          voice_note_duration_sec?: number | null
          voice_note_path?: string | null
        }
        Update: {
          branch_id?: string
          category_amounts?: NonNullable<Json>
          created_at?: string
          entry_date?: string
          expense?: number
          id?: string
          income?: number
          notes?: string
          shift?: string | null
          submitted_by?: string
          voice_note_duration_sec?: number | null
          voice_note_path?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "accounting_entries_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_audit_log: {
        Row: {
          action: string
          actor_label: string
          actor_name: string
          actor_user_id: string
          created_at: string
          details: string
          id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_label: string
          actor_name?: string
          actor_user_id: string
          created_at?: string
          details?: string
          id?: string
        }
        Update: {
          action?: string
          actor_label?: string
          actor_name?: string
          actor_user_id?: string
          created_at?: string
          details?: string
          id?: string
        }
        Relationships: []
      }
      app_settings: {
        Row: {
          admin_whatsapp_phone: string
          central_withdrawal_account_number: string
          currency_code: string
          id: number
          updated_at: string
          welcome_message: string
        }
        ComputedFields: never
        Insert: {
          admin_whatsapp_phone?: string
          central_withdrawal_account_number?: string
          currency_code?: string
          id?: number
          updated_at?: string
          welcome_message?: string
        }
        Update: {
          admin_whatsapp_phone?: string
          central_withdrawal_account_number?: string
          currency_code?: string
          id?: number
          updated_at?: string
          welcome_message?: string
        }
        Relationships: []
      }
      attendance_records: {
        Row: {
          branch_id: string
          clock_in_at: string
          clock_out_at: string | null
          covered_account_ids: string[]
          excused: boolean
          excused_at: string | null
          excused_by: string | null
          grace_minutes: number
          id: string
          is_late: boolean
          late_minutes: number
          penalty_amount: number
          scheduled_end_at: string | null
          scheduled_start_at: string | null
          shift: string
          shift_key: string | null
          shift_start_time: string | null
          staff_id: string | null
          user_id: string
          work_date: string
        }
        ComputedFields: never
        Insert: {
          branch_id: string
          clock_in_at?: string
          clock_out_at?: string | null
          covered_account_ids?: string[]
          excused?: boolean
          excused_at?: string | null
          excused_by?: string | null
          grace_minutes?: number
          id?: string
          is_late?: boolean
          late_minutes?: number
          penalty_amount?: number
          scheduled_end_at?: string | null
          scheduled_start_at?: string | null
          shift?: string
          shift_key?: string | null
          shift_start_time?: string | null
          staff_id?: string | null
          user_id: string
          work_date: string
        }
        Update: {
          branch_id?: string
          clock_in_at?: string
          clock_out_at?: string | null
          covered_account_ids?: string[]
          excused?: boolean
          excused_at?: string | null
          excused_by?: string | null
          grace_minutes?: number
          id?: string
          is_late?: boolean
          late_minutes?: number
          penalty_amount?: number
          scheduled_end_at?: string | null
          scheduled_start_at?: string | null
          shift?: string
          shift_key?: string | null
          shift_start_time?: string | null
          staff_id?: string | null
          user_id?: string
          work_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "attendance_records_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_records_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "staff_members"
            referencedColumns: ["id"]
          },
        ]
      }
      attendance_settings: {
        Row: {
          afternoon_end: string
          afternoon_start: string
          day_end: string
          day_start: string
          grace_minutes: number
          id: boolean
          late_penalty: number
          night_end: string
          night_start: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          afternoon_end?: string
          afternoon_start?: string
          day_end?: string
          day_start?: string
          grace_minutes?: number
          id?: boolean
          late_penalty?: number
          night_end?: string
          night_start?: string
          updated_at?: string
        }
        Update: {
          afternoon_end?: string
          afternoon_start?: string
          day_end?: string
          day_start?: string
          grace_minutes?: number
          id?: boolean
          late_penalty?: number
          night_end?: string
          night_start?: string
          updated_at?: string
        }
        Relationships: []
      }
      branch_sms_links: {
        Row: {
          branch_id: string
          created_at: string
          token: string
        }
        ComputedFields: never
        Insert: {
          branch_id: string
          created_at?: string
          token?: string
        }
        Update: {
          branch_id?: string
          created_at?: string
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "branch_sms_links_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: true
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
        ]
      }
      branch_webhooks: {
        Row: {
          branch_id: string
          updated_at: string
          updated_by: string | null
          url: string
        }
        ComputedFields: never
        Insert: {
          branch_id: string
          updated_at?: string
          updated_by?: string | null
          url: string
        }
        Update: {
          branch_id?: string
          updated_at?: string
          updated_by?: string | null
          url?: string
        }
        Relationships: [
          {
            foreignKeyName: "branch_webhooks_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: true
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
        ]
      }
      branches: {
        Row: {
          balance_state: string | null
          branch_number: number
          created_at: string
          hidden: boolean
          id: string
          mobcash_id: string
          name: string
          night_shift_start_time: string
          shift_start_time: string | null
          target_amount: number
        }
        ComputedFields: never
        Insert: {
          balance_state?: string | null
          branch_number: number
          created_at?: string
          hidden?: boolean
          id?: string
          mobcash_id?: string
          name: string
          night_shift_start_time?: string
          shift_start_time?: string | null
          target_amount?: number
        }
        Update: {
          balance_state?: string | null
          branch_number?: number
          created_at?: string
          hidden?: boolean
          id?: string
          mobcash_id?: string
          name?: string
          night_shift_start_time?: string
          shift_start_time?: string | null
          target_amount?: number
        }
        Relationships: []
      }
      cash_refresh_history: {
        Row: {
          balance_after: number
          balance_before: number
          branch_id: string
          created_at: string
          created_by: string
          id: string
          mobcash_id: string
          review_id: string
          staff_name: string
        }
        ComputedFields: never
        Insert: {
          balance_after: number
          balance_before: number
          branch_id: string
          created_at?: string
          created_by: string
          id?: string
          mobcash_id: string
          review_id: string
          staff_name: string
        }
        Update: {
          balance_after?: number
          balance_before?: number
          branch_id?: string
          created_at?: string
          created_by?: string
          id?: string
          mobcash_id?: string
          review_id?: string
          staff_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "cash_refresh_history_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cash_refresh_history_review_id_fkey"
            columns: ["review_id"]
            isOneToOne: false
            referencedRelation: "cash_refresh_reviews"
            referencedColumns: ["id"]
          },
        ]
      }
      cash_refresh_reviews: {
        Row: {
          actor: string
          confirmed_at: string | null
          created_at: string
          id: string
          rows: NonNullable<Json>
          user_id: string
        }
        ComputedFields: never
        Insert: {
          actor: string
          confirmed_at?: string | null
          created_at?: string
          id?: string
          rows: NonNullable<Json>
          user_id: string
        }
        Update: {
          actor?: string
          confirmed_at?: string | null
          created_at?: string
          id?: string
          rows?: NonNullable<Json>
          user_id?: string
        }
        Relationships: []
      }
      cash_requests: {
        Row: {
          amount: number
          balance_after: number | null
          balance_before: number | null
          branch_id: string
          created_at: string
          id: string
          notify_branch_id: string | null
          received_at: string | null
          received_by: string | null
          received_staff_name: string
          refresh_path: string | null
          requested_by: string
          sent_at: string | null
          sent_by: string | null
          sent_receipt_path: string | null
          staff_name: string
          status: string
          synced_balance: number | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          balance_after?: number | null
          balance_before?: number | null
          branch_id: string
          created_at?: string
          id?: string
          notify_branch_id?: string | null
          received_at?: string | null
          received_by?: string | null
          received_staff_name?: string
          refresh_path?: string | null
          requested_by: string
          sent_at?: string | null
          sent_by?: string | null
          sent_receipt_path?: string | null
          staff_name?: string
          status?: string
          synced_balance?: number | null
        }
        Update: {
          amount?: number
          balance_after?: number | null
          balance_before?: number | null
          branch_id?: string
          created_at?: string
          id?: string
          notify_branch_id?: string | null
          received_at?: string | null
          received_by?: string | null
          received_staff_name?: string
          refresh_path?: string | null
          requested_by?: string
          sent_at?: string | null
          sent_by?: string | null
          sent_receipt_path?: string | null
          staff_name?: string
          status?: string
          synced_balance?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "cash_requests_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cash_requests_notify_branch_id_fkey"
            columns: ["notify_branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
        ]
      }
      cashier_balances: {
        Row: {
          branch_id: string
          edahab: number
          edahab_slsh: number | null
          edahab_slsh_sms_at: string | null
          edahab_sms_at: string | null
          mobcash: number
          threshold: number
          updated_at: string
          zaad: number
          zaad_slsh: number | null
          zaad_slsh_sms_at: string | null
          zaad_sms_at: string | null
        }
        ComputedFields: never
        Insert: {
          branch_id: string
          edahab?: number
          edahab_slsh?: number | null
          edahab_slsh_sms_at?: string | null
          edahab_sms_at?: string | null
          mobcash?: number
          threshold?: number
          updated_at?: string
          zaad?: number
          zaad_slsh?: number | null
          zaad_slsh_sms_at?: string | null
          zaad_sms_at?: string | null
        }
        Update: {
          branch_id?: string
          edahab?: number
          edahab_slsh?: number | null
          edahab_slsh_sms_at?: string | null
          edahab_sms_at?: string | null
          mobcash?: number
          threshold?: number
          updated_at?: string
          zaad?: number
          zaad_slsh?: number | null
          zaad_slsh_sms_at?: string | null
          zaad_sms_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cashier_balances_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: true
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
        ]
      }
      cashier_transactions: {
        Row: {
          amount: number
          branch_id: string
          created_at: string
          created_by: string
          edahab_after: number
          id: string
          kind: string
          message: string
          mobcash_after: number
          reference_id: string | null
          reference_key: string | null
          staff_name: string
          wallet: string | null
          zaad_after: number
        }
        ComputedFields: never
        Insert: {
          amount?: number
          branch_id: string
          created_at?: string
          created_by: string
          edahab_after: number
          id?: string
          kind: string
          message?: string
          mobcash_after: number
          reference_id?: string | null
          reference_key?: string | null
          staff_name?: string
          wallet?: string | null
          zaad_after: number
        }
        Update: {
          amount?: number
          branch_id?: string
          created_at?: string
          created_by?: string
          edahab_after?: number
          id?: string
          kind?: string
          message?: string
          mobcash_after?: number
          reference_id?: string | null
          reference_key?: string | null
          staff_name?: string
          wallet?: string | null
          zaad_after?: number
        }
        Relationships: [
          {
            foreignKeyName: "cashier_transactions_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
        ]
      }
      company_records: {
        Row: {
          body: string
          created_at: string
          created_by: string
          fields: NonNullable<Json>
          id: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          body?: string
          created_at?: string
          created_by?: string
          fields?: NonNullable<Json>
          id?: string
          title: string
          updated_at?: string
        }
        Update: {
          body?: string
          created_at?: string
          created_by?: string
          fields?: NonNullable<Json>
          id?: string
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      company_records_lock: {
        Row: {
          id: boolean
          pin_hash: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          id?: boolean
          pin_hash: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: boolean
          pin_hash?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      company_records_unlocks: {
        Row: {
          expires_at: string
          session_key: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          expires_at: string
          session_key: string
          user_id: string
        }
        Update: {
          expires_at?: string
          session_key?: string
          user_id?: string
        }
        Relationships: []
      }
      company_rules: {
        Row: {
          body: string
          created_at: string
          created_by: string
          id: string
          title: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          body?: string
          created_at?: string
          created_by?: string
          id?: string
          title: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          body?: string
          created_at?: string
          created_by?: string
          id?: string
          title?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      daily_closings: {
        Row: {
          branch_id: string
          closing_balance: number
          closing_date: string
          created_at: string
          deducted_amount: number
          id: string
          notes: string
          shift: string | null
          submitted_amount: number | null
          submitted_by: string
          target_amount: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          branch_id: string
          closing_balance: number
          closing_date?: string
          created_at?: string
          deducted_amount?: number
          id?: string
          notes?: string
          shift?: string | null
          submitted_amount?: number | null
          submitted_by: string
          target_amount?: number
          updated_at?: string
        }
        Update: {
          branch_id?: string
          closing_balance?: number
          closing_date?: string
          created_at?: string
          deducted_amount?: number
          id?: string
          notes?: string
          shift?: string | null
          submitted_amount?: number | null
          submitted_by?: string
          target_amount?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "daily_closings_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
        ]
      }
      daily_reports: {
        Row: {
          commission: number
          report_date: string
          updated_at: string
          updated_by: string
        }
        ComputedFields: never
        Insert: {
          commission?: number
          report_date: string
          updated_at?: string
          updated_by: string
        }
        Update: {
          commission?: number
          report_date?: string
          updated_at?: string
          updated_by?: string
        }
        Relationships: []
      }
      feature_permissions: {
        Row: {
          audience: string
          feature_key: string
          level: string
          subject: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          audience: string
          feature_key: string
          level: string
          subject?: string
          updated_at?: string
        }
        Update: {
          audience?: string
          feature_key?: string
          level?: string
          subject?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "feature_permissions_feature_key_fkey"
            columns: ["feature_key"]
            isOneToOne: false
            referencedRelation: "feature_registry"
            referencedColumns: ["key"]
          },
        ]
      }
      feature_registry: {
        Row: {
          created_at: string
          description: string
          employee_default: string
          hidden: boolean
          is_custom: boolean
          key: string
          label: string
          manager_default: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string
          employee_default?: string
          hidden?: boolean
          is_custom?: boolean
          key: string
          label: string
          manager_default?: string
        }
        Update: {
          created_at?: string
          description?: string
          employee_default?: string
          hidden?: boolean
          is_custom?: boolean
          key?: string
          label?: string
          manager_default?: string
        }
        Relationships: []
      }
      internal_messages: {
        Row: {
          admin_read_at: string | null
          admin_voice_played_at: string | null
          attachment_name: string | null
          attachment_path: string | null
          body: string
          created_at: string
          entry_id: string | null
          id: string
          is_broadcast: boolean
          kind: string
          recipient_branch_id: string | null
          sender_branch_id: string | null
          sender_label: string | null
          sender_user_id: string
          voice_note_duration_sec: number | null
          voice_note_path: string | null
        }
        ComputedFields: never
        Insert: {
          admin_read_at?: string | null
          admin_voice_played_at?: string | null
          attachment_name?: string | null
          attachment_path?: string | null
          body?: string
          created_at?: string
          entry_id?: string | null
          id?: string
          is_broadcast?: boolean
          kind?: string
          recipient_branch_id?: string | null
          sender_branch_id?: string | null
          sender_label?: string | null
          sender_user_id: string
          voice_note_duration_sec?: number | null
          voice_note_path?: string | null
        }
        Update: {
          admin_read_at?: string | null
          admin_voice_played_at?: string | null
          attachment_name?: string | null
          attachment_path?: string | null
          body?: string
          created_at?: string
          entry_id?: string | null
          id?: string
          is_broadcast?: boolean
          kind?: string
          recipient_branch_id?: string | null
          sender_branch_id?: string | null
          sender_label?: string | null
          sender_user_id?: string
          voice_note_duration_sec?: number | null
          voice_note_path?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "internal_messages_entry_id_fkey"
            columns: ["entry_id"]
            isOneToOne: false
            referencedRelation: "accounting_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "internal_messages_recipient_branch_id_fkey"
            columns: ["recipient_branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "internal_messages_sender_branch_id_fkey"
            columns: ["sender_branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
        ]
      }
      merchant_api_credentials: {
        Row: {
          edahab_api_key: string
          edahab_secret_key: string
          id: boolean
          updated_at: string
          updated_by: string | null
          waafi_api_key: string
          waafi_api_user_id: string
          waafi_merchant_uid: string
        }
        ComputedFields: never
        Insert: {
          edahab_api_key?: string
          edahab_secret_key?: string
          id?: boolean
          updated_at?: string
          updated_by?: string | null
          waafi_api_key?: string
          waafi_api_user_id?: string
          waafi_merchant_uid?: string
        }
        Update: {
          edahab_api_key?: string
          edahab_secret_key?: string
          id?: boolean
          updated_at?: string
          updated_by?: string | null
          waafi_api_key?: string
          waafi_api_user_id?: string
          waafi_merchant_uid?: string
        }
        Relationships: []
      }
      message_reads: {
        Row: {
          branch_id: string
          message_id: string
          read_at: string
          read_by: string
          voice_played_at: string | null
        }
        ComputedFields: never
        Insert: {
          branch_id: string
          message_id: string
          read_at?: string
          read_by: string
          voice_played_at?: string | null
        }
        Update: {
          branch_id?: string
          message_id?: string
          read_at?: string
          read_by?: string
          voice_played_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "message_reads_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "message_reads_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "internal_messages"
            referencedColumns: ["id"]
          },
        ]
      }
      message_thread_reads: {
        Row: {
          last_read_at: string
          thread_key: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          last_read_at?: string
          thread_key: string
          user_id: string
        }
        Update: {
          last_read_at?: string
          thread_key?: string
          user_id?: string
        }
        Relationships: []
      }
      module_items: {
        Row: {
          body: string
          created_at: string
          created_by: string
          feature_key: string
          id: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          body?: string
          created_at?: string
          created_by?: string
          feature_key: string
          id?: string
          title: string
          updated_at?: string
        }
        Update: {
          body?: string
          created_at?: string
          created_by?: string
          feature_key?: string
          id?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "module_items_feature_key_fkey"
            columns: ["feature_key"]
            isOneToOne: false
            referencedRelation: "feature_registry"
            referencedColumns: ["key"]
          },
        ]
      }
      profiles: {
        Row: {
          branch_id: string | null
          created_at: string
          email: string
          full_name: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          branch_id?: string | null
          created_at?: string
          email?: string
          full_name?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          branch_id?: string | null
          created_at?: string
          email?: string
          full_name?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "profiles_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
        ]
      }
      push_dispatches: {
        Row: {
          claimed_at: string
          message_id: string
        }
        ComputedFields: never
        Insert: {
          claimed_at?: string
          message_id: string
        }
        Update: {
          claimed_at?: string
          message_id?: string
        }
        Relationships: []
      }
      push_subscriptions: {
        Row: {
          auth: string
          created_at: string
          endpoint: string
          id: string
          p256dh: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          auth: string
          created_at?: string
          endpoint: string
          id?: string
          p256dh: string
          updated_at?: string
          user_id: string
        }
        Update: {
          auth?: string
          created_at?: string
          endpoint?: string
          id?: string
          p256dh?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      slsh_ledger_entries: {
        Row: {
          amount: number
          batch_id: string
          branch_id: string | null
          created_at: string
          id: string
          source_name: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          batch_id: string
          branch_id?: string | null
          created_at?: string
          id?: string
          source_name?: string
        }
        Update: {
          amount?: number
          batch_id?: string
          branch_id?: string | null
          created_at?: string
          id?: string
          source_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "slsh_ledger_entries_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "slsh_withdrawal_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "slsh_ledger_entries_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
        ]
      }
      slsh_transfers: {
        Row: {
          amount: number
          attempts: number
          batch_id: string
          branch_id: string
          claimed_at: string | null
          created_at: string
          id: string
          last_error: string
          manual: boolean
          sent_at: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          attempts?: number
          batch_id: string
          branch_id: string
          claimed_at?: string | null
          created_at?: string
          id?: string
          last_error?: string
          manual?: boolean
          sent_at?: string | null
          status?: string
        }
        Update: {
          amount?: number
          attempts?: number
          batch_id?: string
          branch_id?: string
          claimed_at?: string | null
          created_at?: string
          id?: string
          last_error?: string
          manual?: boolean
          sent_at?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "slsh_transfers_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "slsh_withdrawal_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "slsh_transfers_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
        ]
      }
      slsh_withdrawal_batches: {
        Row: {
          batch_date: string
          central_account_number: string | null
          created_at: string
          created_by: string
          created_label: string
          id: string
          notes: string
          total_amount: number
        }
        ComputedFields: never
        Insert: {
          batch_date: string
          central_account_number?: string | null
          created_at?: string
          created_by: string
          created_label?: string
          id?: string
          notes?: string
          total_amount: number
        }
        Update: {
          batch_date?: string
          central_account_number?: string | null
          created_at?: string
          created_by?: string
          created_label?: string
          id?: string
          notes?: string
          total_amount?: number
        }
        Relationships: []
      }
      sms_balance_events: {
        Row: {
          balance: number
          branch_id: string
          currency: string
          event_at: string
          event_key: string
          received_at: string
          wallet: string
        }
        ComputedFields: never
        Insert: {
          balance: number
          branch_id: string
          currency: string
          event_at: string
          event_key: string
          received_at?: string
          wallet: string
        }
        Update: {
          balance?: number
          branch_id?: string
          currency?: string
          event_at?: string
          event_key?: string
          received_at?: string
          wallet?: string
        }
        Relationships: [
          {
            foreignKeyName: "sms_balance_events_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
        ]
      }
      staff_account_assignments: {
        Row: {
          branch_id: string
          staff_id: string
        }
        ComputedFields: never
        Insert: {
          branch_id: string
          staff_id: string
        }
        Update: {
          branch_id?: string
          staff_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "staff_account_assignments_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_account_assignments_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "staff_members"
            referencedColumns: ["id"]
          },
        ]
      }
      staff_document_submissions: {
        Row: {
          branch_id: string
          documents: NonNullable<Json>
          info: NonNullable<Json>
          review_note: string
          reviewed_at: string | null
          reviewed_by: string | null
          rules_accepted: boolean
          staff_id: string
          status: string
          submitted_at: string
          submitted_by: string
        }
        ComputedFields: never
        Insert: {
          branch_id: string
          documents?: NonNullable<Json>
          info?: NonNullable<Json>
          review_note?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          rules_accepted?: boolean
          staff_id: string
          status?: string
          submitted_at?: string
          submitted_by: string
        }
        Update: {
          branch_id?: string
          documents?: NonNullable<Json>
          info?: NonNullable<Json>
          review_note?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          rules_accepted?: boolean
          staff_id?: string
          status?: string
          submitted_at?: string
          submitted_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "staff_document_submissions_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_document_submissions_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: true
            referencedRelation: "staff_members"
            referencedColumns: ["id"]
          },
        ]
      }
      staff_files_lock: {
        Row: {
          id: boolean
          pin_hash: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          id?: boolean
          pin_hash: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: boolean
          pin_hash?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      staff_files_unlocks: {
        Row: {
          expires_at: string
          session_key: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          expires_at: string
          session_key: string
          user_id: string
        }
        Update: {
          expires_at?: string
          session_key?: string
          user_id?: string
        }
        Relationships: []
      }
      staff_members: {
        Row: {
          active: boolean
          branch_id: string
          created_at: string
          full_name: string
          id: string
          preferred_shift: string
          shift: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          branch_id: string
          created_at?: string
          full_name: string
          id?: string
          preferred_shift?: string
          shift?: string
        }
        Update: {
          active?: boolean
          branch_id?: string
          created_at?: string
          full_name?: string
          id?: string
          preferred_shift?: string
          shift?: string
        }
        Relationships: [
          {
            foreignKeyName: "staff_members_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
        ]
      }
      staff_profiles: {
        Row: {
          allowance: number
          commission_rate: number
          contract_path: string | null
          created_at: string
          employment_status: string
          guarantor_doc_path: string | null
          guarantor_name: string
          guarantor_phone: string
          guarantor_relation: string
          home_address: string
          id_photo_path: string | null
          job_title: string
          monthly_salary: number
          phone: string
          photo_path: string | null
          staff_id: string
          start_date: string | null
          updated_at: string
          updated_by: string | null
          verification_checklist: NonNullable<Json>
          wallet_number: string
        }
        ComputedFields: never
        Insert: {
          allowance?: number
          commission_rate?: number
          contract_path?: string | null
          created_at?: string
          employment_status?: string
          guarantor_doc_path?: string | null
          guarantor_name?: string
          guarantor_phone?: string
          guarantor_relation?: string
          home_address?: string
          id_photo_path?: string | null
          job_title?: string
          monthly_salary?: number
          phone?: string
          photo_path?: string | null
          staff_id: string
          start_date?: string | null
          updated_at?: string
          updated_by?: string | null
          verification_checklist?: NonNullable<Json>
          wallet_number?: string
        }
        Update: {
          allowance?: number
          commission_rate?: number
          contract_path?: string | null
          created_at?: string
          employment_status?: string
          guarantor_doc_path?: string | null
          guarantor_name?: string
          guarantor_phone?: string
          guarantor_relation?: string
          home_address?: string
          id_photo_path?: string | null
          job_title?: string
          monthly_salary?: number
          phone?: string
          photo_path?: string | null
          staff_id?: string
          start_date?: string | null
          updated_at?: string
          updated_by?: string | null
          verification_checklist?: NonNullable<Json>
          wallet_number?: string
        }
        Relationships: [
          {
            foreignKeyName: "staff_profiles_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: true
            referencedRelation: "staff_members"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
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
      whatsapp_outbound_messages: {
        Row: {
          created_at: string
          delivered_at: string | null
          entry_id: string | null
          error_details: Json | null
          failed_at: string | null
          id: string
          message_body: string
          provider_message_id: string | null
          read_at: string | null
          recipient_phone: string
          sent_at: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          delivered_at?: string | null
          entry_id?: string | null
          error_details?: Json | null
          failed_at?: string | null
          id?: string
          message_body: string
          provider_message_id?: string | null
          read_at?: string | null
          recipient_phone: string
          sent_at?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          delivered_at?: string | null
          entry_id?: string | null
          error_details?: Json | null
          failed_at?: string | null
          id?: string
          message_body?: string
          provider_message_id?: string | null
          read_at?: string | null
          recipient_phone?: string
          sent_at?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_outbound_messages_entry_id_fkey"
            columns: ["entry_id"]
            isOneToOne: false
            referencedRelation: "accounting_entries"
            referencedColumns: ["id"]
          },
        ]
      }
      whatsapp_webhook_events: {
        Row: {
          attempts: number
          deferred_until: string | null
          delivery_id: string
          event: string
          id: string
          next_retry_at: string
          payload: NonNullable<Json>
          processed_at: string | null
          processing_error: string | null
          received_at: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          deferred_until?: string | null
          delivery_id: string
          event: string
          id?: string
          next_retry_at?: string
          payload: NonNullable<Json>
          processed_at?: string | null
          processing_error?: string | null
          received_at?: string
        }
        Update: {
          attempts?: number
          deferred_until?: string | null
          delivery_id?: string
          event?: string
          id?: string
          next_retry_at?: string
          payload?: NonNullable<Json>
          processed_at?: string | null
          processing_error?: string | null
          received_at?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      active_work_shift: {
        Args: { _at: string; _branch_id: string }
        Returns: string
      }
      add_branch: {
        Args: { _mobcash_id?: string; _name: string; _target?: number }
        Returns: string
      }
      admin_close_staff_shifts: { Args: { _staff_id: string }; Returns: number }
      admin_label: { Args: { _user_id: string }; Returns: string }
      apply_cash_refresh: {
        Args: {
          _actor: string
          _balance: number
          _path: string
          _request_id: string
          _user_id: string
        }
        Returns: {
          new_balance: number
          old_balance: number
        }[]
      }
      apply_sms_balance_sync: {
        Args: {
          _balance: number
          _currency: string
          _event_at?: string
          _event_key: string
          _shop: string
          _token: string
          _wallet: string
        }
        Returns: string
      }
      assign_staff_accounts: {
        Args: { _accounts: string[]; _shift: string; _staff_id: string }
        Returns: undefined
      }
      attendance_payroll: {
        Args: { _month: string }
        Returns: {
          days_worked: number
          deduction: number
          excused_count: number
          late_count: number
          staff_id: string
        }[]
      }
      attendance_previous_shift_ended: {
        Args: {
          _ended: string
          _next_start: string
          _now: string
          _started: string
        }
        Returns: boolean
      }
      attendance_shift_timing: {
        Args: { _deadline: string; _shift: string; _timestamp: string }
        Returns: {
          is_late: boolean
          late_minutes: number
          work_date: string
        }[]
      }
      branch_directory: {
        Args: Record<PropertyKey, never>
        Returns: {
          branch_number: number
          id: string
          name: string
        }[]
      }
      branch_shift_staff: {
        Args: Record<PropertyKey, never>
        Returns: {
          accounts: Json
          active: boolean
          branch_id: string
          full_name: string
          id: string
          shift: string
        }[]
      }
      can_submit_staff_documents: {
        Args: { _staff_id: string }
        Returns: boolean
      }
      cancel_cash_request: { Args: { _request_id: string }; Returns: undefined }
      cash_actor_name: { Args: { _staff_id: string }; Returns: string }
      cash_can_write: { Args: { _branch_id: string }; Returns: boolean }
      cash_money: { Args: { _amount: number }; Returns: string }
      cash_reference_key: { Args: { _reference: string }; Returns: string }
      cash_refresh_precheck: {
        Args: { _request_id: string; _staff_id?: string }
        Returns: {
          actor: string
          branch_id: string
          branch_name: string
          mobcash_id: string
        }[]
      }
      cashier_overview: {
        Args: Record<PropertyKey, never>
        Returns: {
          branch_id: string
          branch_number: number
          edahab: number
          mobcash: number
          mobcash_id: string
          name: string
          threshold: number
          updated_at: string
          zaad: number
        }[]
      }
      check_transaction_reference: {
        Args: { _reference: string }
        Returns: {
          amount: number
          branch_name: string
          created_at: string
          mobcash_id: string
          staff_name: string
          wallet: string
        }[]
      }
      claim_pending_push_messages: {
        Args: Record<PropertyKey, never>
        Returns: {
          admin_read_at: string | null
          admin_voice_played_at: string | null
          attachment_name: string | null
          attachment_path: string | null
          body: string
          created_at: string
          entry_id: string | null
          id: string
          is_broadcast: boolean
          kind: string
          recipient_branch_id: string | null
          sender_branch_id: string | null
          sender_label: string | null
          sender_user_id: string
          voice_note_duration_sec: number | null
          voice_note_path: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "internal_messages"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      claim_slsh_transfers: {
        Args: { _branch_id: string }
        Returns: {
          amount: number
          ids: string[]
        }[]
      }
      clock_in_accounts: {
        Args: { _accounts: string[]; _shift: string; _staff_id: string }
        Returns: {
          branch_id: string
          clock_in_at: string
          clock_out_at: string | null
          covered_account_ids: string[]
          excused: boolean
          excused_at: string | null
          excused_by: string | null
          grace_minutes: number
          id: string
          is_late: boolean
          late_minutes: number
          penalty_amount: number
          scheduled_end_at: string | null
          scheduled_start_at: string | null
          shift: string
          shift_key: string | null
          shift_start_time: string | null
          staff_id: string | null
          user_id: string
          work_date: string
        }
        SetofOptions: {
          from: "*"
          to: "attendance_records"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      company_records_pin_is_set: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      company_records_session_key: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      company_records_unlocked: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      confirm_cash_received: {
        Args: {
          _exact_balance?: number
          _request_id: string
          _staff_id?: string
        }
        Returns: undefined
      }
      confirm_cash_refresh_review: {
        Args: { _review_id: string }
        Returns: number
      }
      correct_attendance: {
        Args: {
          _accounts: string[]
          _clock_in: string
          _clock_out: string
          _record_id: string
        }
        Returns: undefined
      }
      current_welcome_message: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      current_withdrawal_account_number: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      delete_branch: { Args: { _branch_id: string }; Returns: undefined }
      ensure_branch_sms_link: { Args: { _branch_id: string }; Returns: string }
      feature_access: {
        Args: { _key: string; _write?: boolean }
        Returns: boolean
      }
      feature_level: { Args: { _key: string }; Returns: string }
      finish_slsh_transfers: {
        Args: { _actor: string; _error?: string; _ids: string[]; _ok: boolean }
        Returns: undefined
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      is_assigned_branch_user: { Args: { _user_id: string }; Returns: boolean }
      is_branch_member: {
        Args: { _branch_id: string; _user_id: string }
        Returns: boolean
      }
      latest_daily_closings: {
        Args: Record<PropertyKey, never>
        Returns: {
          branch_id: string
          closing_balance: number
          closing_date: string
          created_at: string
          deducted_amount: number
          id: string
          notes: string
          shift: string | null
          submitted_amount: number | null
          submitted_by: string
          target_amount: number
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "daily_closings"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      lock_company_records: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      lock_staff_files: { Args: Record<PropertyKey, never>; Returns: undefined }
      log_admin_action: {
        Args: { _action: string; _actor: string; _details: string }
        Returns: undefined
      }
      mark_cash_sent: {
        Args: { _receipt_path?: string; _request_id: string }
        Returns: undefined
      }
      mark_messages_read: { Args: { _message_ids: string[] }; Returns: number }
      mark_voice_played: { Args: { _message_id: string }; Returns: boolean }
      my_cashier_ids: { Args: Record<PropertyKey, never>; Returns: string[] }
      my_feature_levels: {
        Args: Record<PropertyKey, never>
        Returns: {
          key: string
          level: string
        }[]
      }
      my_staff_document_status: {
        Args: Record<PropertyKey, never>
        Returns: {
          full_name: string
          has_contract: boolean
          has_guarantor: boolean
          has_id: boolean
          review_note: string
          rules_accepted: boolean
          staff_id: string
          status: string
        }[]
      }
      record_account_heartbeat: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      record_cashier_deposit: {
        Args: {
          _amount: number
          _branch_id: string
          _message?: string
          _reference: string
          _staff_id?: string
          _wallet: string
        }
        Returns: string
      }
      refresh_branch_balance_state: {
        Args: { _branch_id: string }
        Returns: undefined
      }
      request_cash_topup: {
        Args: { _amount: number; _branch_id: string; _staff_id?: string }
        Returns: string
      }
      review_staff_documents: {
        Args: {
          _approve: boolean
          _documents?: Json
          _note?: string
          _staff_id: string
        }
        Returns: undefined
      }
      save_reconciliation_rows: { Args: { _rows: Json }; Returns: undefined }
      save_slsh_withdrawal: {
        Args: { _batch_date: string; _items: Json; _notes: string }
        Returns: string
      }
      save_staff_file: {
        Args: {
          _branch_id: string
          _full_name: string
          _profile: Json
          _shift: string
          _staff_id: string
        }
        Returns: string
      }
      set_attendance_excused: {
        Args: { _excused: boolean; _record_id: string }
        Returns: boolean
      }
      set_branch_hidden: {
        Args: { _branch_id: string; _hidden: boolean }
        Returns: undefined
      }
      set_branch_mobcash_id: {
        Args: { _branch_id: string; _mobcash_id: string }
        Returns: undefined
      }
      set_branch_shift_times: {
        Args: { _branch_id: string; _day: string; _night: string }
        Returns: boolean
      }
      set_cashier_setup: {
        Args: {
          _branch_id: string
          _edahab: number
          _mobcash: number
          _mobcash_id: string
          _threshold: number
          _zaad: number
        }
        Returns: undefined
      }
      set_company_records_pin: {
        Args: { _current_pin?: string; _new_pin: string }
        Returns: undefined
      }
      set_staff_files_pin: {
        Args: { _current_pin?: string; _new_pin: string }
        Returns: undefined
      }
      set_welcome_message: { Args: { _message: string }; Returns: string }
      set_withdrawal_account_number: {
        Args: { _number: string }
        Returns: string
      }
      settle_slsh_transfers: {
        Args: { _branch_id: string; _received: boolean }
        Returns: undefined
      }
      shift_for_time: {
        Args: { _at: string; _day: string; _night: string }
        Returns: string
      }
      slsh_account_balances: {
        Args: Record<PropertyKey, never>
        Returns: {
          balance: number
          branch_id: string
        }[]
      }
      slsh_owed_balances: {
        Args: Record<PropertyKey, never>
        Returns: {
          branch_id: string
          failed: boolean
          owed: number
          stuck: boolean
        }[]
      }
      smart_attendance_timing: {
        Args: { _at: string; _end: string; _grace: number; _start: string }
        Returns: {
          ends_at: string
          is_late: boolean
          late_minutes: number
          starts_at: string
          work_date: string
        }[]
      }
      smart_clock_in_shift: {
        Args: {
          _afternoon: string
          _at: string
          _day: string
          _night: string
          _preferred: string
          _requested: string
        }
        Returns: string
      }
      staff_check_in: {
        Args: { _shift: string; _staff_id: string }
        Returns: {
          branch_id: string
          clock_in_at: string
          clock_out_at: string | null
          covered_account_ids: string[]
          excused: boolean
          excused_at: string | null
          excused_by: string | null
          grace_minutes: number
          id: string
          is_late: boolean
          late_minutes: number
          penalty_amount: number
          scheduled_end_at: string | null
          scheduled_start_at: string | null
          shift: string
          shift_key: string | null
          shift_start_time: string | null
          staff_id: string | null
          user_id: string
          work_date: string
        }
        SetofOptions: {
          from: "*"
          to: "attendance_records"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      staff_check_out: {
        Args: { _record_id: string }
        Returns: {
          branch_id: string
          clock_in_at: string
          clock_out_at: string | null
          covered_account_ids: string[]
          excused: boolean
          excused_at: string | null
          excused_by: string | null
          grace_minutes: number
          id: string
          is_late: boolean
          late_minutes: number
          penalty_amount: number
          scheduled_end_at: string | null
          scheduled_start_at: string | null
          shift: string
          shift_key: string | null
          shift_start_time: string | null
          staff_id: string | null
          user_id: string
          work_date: string
        }
        SetofOptions: {
          from: "*"
          to: "attendance_records"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      staff_files_pin_is_set: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      staff_files_session_key: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      staff_files_unlocked: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      submit_staff_documents: {
        Args: {
          _documents: Json
          _info: Json
          _rules_accepted: boolean
          _staff_id: string
        }
        Returns: undefined
      }
      sync_cashier_balances: {
        Args: {
          _branch_id: string
          _edahab?: number
          _mobcash?: number
          _staff_id?: string
          _zaad?: number
        }
        Returns: undefined
      }
      unlock_company_records: { Args: { _pin: string }; Returns: boolean }
      unlock_staff_files: { Args: { _pin: string }; Returns: boolean }
    }
    Enums: {
      app_role: "admin" | "branch" | "main_admin"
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
      app_role: ["admin", "branch", "main_admin"],
    },
  },
} as const
