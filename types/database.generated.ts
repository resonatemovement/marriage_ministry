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
      assessment_attempt_scores: {
        Row: {
          assessment_version_id: string
          attempt_id: string
          category_id: string
          is_primary: boolean
          rank: number
          score: number
        }
        ComputedFields: never
        Insert: {
          assessment_version_id: string
          attempt_id: string
          category_id: string
          is_primary: boolean
          rank: number
          score: number
        }
        Update: {
          assessment_version_id?: string
          attempt_id?: string
          category_id?: string
          is_primary?: boolean
          rank?: number
          score?: number
        }
        Relationships: [
          {
            foreignKeyName: "assessment_attempt_scores_attempt_id_fkey"
            columns: ["attempt_id"]
            isOneToOne: false
            referencedRelation: "assessment_attempts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assessment_attempt_scores_category_version_fk"
            columns: ["category_id", "assessment_version_id"]
            isOneToOne: false
            referencedRelation: "assessment_categories"
            referencedColumns: ["id", "assessment_version_id"]
          },
        ]
      }
      assessment_attempts: {
        Row: {
          attempt_number: number
          id: string
          participant_assignment_id: string
          profile_id: string
          started_at: string
          status: Database["public"]["Enums"]["assessment_attempt_status"]
          submitted_at: string | null
        }
        ComputedFields: never
        Insert: {
          attempt_number: number
          id?: string
          participant_assignment_id: string
          profile_id: string
          started_at?: string
          status?: Database["public"]["Enums"]["assessment_attempt_status"]
          submitted_at?: string | null
        }
        Update: {
          attempt_number?: number
          id?: string
          participant_assignment_id?: string
          profile_id?: string
          started_at?: string
          status?: Database["public"]["Enums"]["assessment_attempt_status"]
          submitted_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "assessment_attempts_assignment_profile_fk"
            columns: ["participant_assignment_id", "profile_id"]
            isOneToOne: false
            referencedRelation: "assessment_participant_assignments"
            referencedColumns: ["id", "profile_id"]
          },
          {
            foreignKeyName: "assessment_attempts_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      assessment_case_overrides: {
        Row: {
          assessment_id: string
          configured_at: string
          configured_by: string
          counseling_case_id: string
          session_id: string
        }
        ComputedFields: never
        Insert: {
          assessment_id: string
          configured_at?: string
          configured_by: string
          counseling_case_id: string
          session_id: string
        }
        Update: {
          assessment_id?: string
          configured_at?: string
          configured_by?: string
          counseling_case_id?: string
          session_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "assessment_case_overrides_assessment_id_fkey"
            columns: ["assessment_id"]
            isOneToOne: false
            referencedRelation: "assessment_definitions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assessment_case_overrides_configured_by_fkey"
            columns: ["configured_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assessment_case_overrides_counseling_case_id_fkey"
            columns: ["counseling_case_id"]
            isOneToOne: false
            referencedRelation: "counseling_cases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assessment_case_overrides_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      assessment_case_schedules: {
        Row: {
          assessment_id: string
          assessment_version_id: string
          case_session_id: string | null
          configured_at: string
          configured_by: string
          counseling_case_id: string
          id: string
          progression_case_session_id: string | null
          required_for_progression: boolean
          schedule_source: Database["public"]["Enums"]["assessment_schedule_source"]
          session_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          assessment_id: string
          assessment_version_id: string
          case_session_id?: string | null
          configured_at?: string
          configured_by: string
          counseling_case_id: string
          id?: string
          progression_case_session_id?: string | null
          required_for_progression?: boolean
          schedule_source: Database["public"]["Enums"]["assessment_schedule_source"]
          session_id: string
          updated_at?: string
        }
        Update: {
          assessment_id?: string
          assessment_version_id?: string
          case_session_id?: string | null
          configured_at?: string
          configured_by?: string
          counseling_case_id?: string
          id?: string
          progression_case_session_id?: string | null
          required_for_progression?: boolean
          schedule_source?: Database["public"]["Enums"]["assessment_schedule_source"]
          session_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "assessment_case_schedules_assessment_id_fkey"
            columns: ["assessment_id"]
            isOneToOne: false
            referencedRelation: "assessment_definitions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assessment_case_schedules_assessment_version_id_fkey"
            columns: ["assessment_version_id"]
            isOneToOne: false
            referencedRelation: "assessment_versions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assessment_case_schedules_case_session_id_fkey"
            columns: ["case_session_id"]
            isOneToOne: false
            referencedRelation: "case_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assessment_case_schedules_configured_by_fkey"
            columns: ["configured_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assessment_case_schedules_counseling_case_id_fkey"
            columns: ["counseling_case_id"]
            isOneToOne: false
            referencedRelation: "counseling_cases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assessment_case_schedules_progression_case_session_id_fkey"
            columns: ["progression_case_session_id"]
            isOneToOne: false
            referencedRelation: "case_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assessment_case_schedules_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      assessment_categories: {
        Row: {
          assessment_version_id: string
          category_key: string
          id: string
          label: string
          position: number
        }
        ComputedFields: never
        Insert: {
          assessment_version_id: string
          category_key: string
          id?: string
          label: string
          position: number
        }
        Update: {
          assessment_version_id?: string
          category_key?: string
          id?: string
          label?: string
          position?: number
        }
        Relationships: [
          {
            foreignKeyName: "assessment_categories_assessment_version_id_fkey"
            columns: ["assessment_version_id"]
            isOneToOne: false
            referencedRelation: "assessment_versions"
            referencedColumns: ["id"]
          },
        ]
      }
      assessment_choice_scores: {
        Row: {
          assessment_version_id: string
          category_id: string
          choice_id: string
        }
        ComputedFields: never
        Insert: {
          assessment_version_id: string
          category_id: string
          choice_id: string
        }
        Update: {
          assessment_version_id?: string
          category_id?: string
          choice_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "assessment_choice_scores_category_version_fk"
            columns: ["category_id", "assessment_version_id"]
            isOneToOne: false
            referencedRelation: "assessment_categories"
            referencedColumns: ["id", "assessment_version_id"]
          },
          {
            foreignKeyName: "assessment_choice_scores_choice_id_fkey"
            columns: ["choice_id"]
            isOneToOne: true
            referencedRelation: "assessment_choices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assessment_choice_scores_choice_version_fk"
            columns: ["choice_id", "assessment_version_id"]
            isOneToOne: false
            referencedRelation: "assessment_choices"
            referencedColumns: ["id", "assessment_version_id"]
          },
        ]
      }
      assessment_choices: {
        Row: {
          assessment_version_id: string
          id: string
          label: string
          position: number
          question_id: string
        }
        ComputedFields: never
        Insert: {
          assessment_version_id: string
          id?: string
          label: string
          position: number
          question_id: string
        }
        Update: {
          assessment_version_id?: string
          id?: string
          label?: string
          position?: number
          question_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "assessment_choices_question_version_fk"
            columns: ["question_id", "assessment_version_id"]
            isOneToOne: false
            referencedRelation: "assessment_questions"
            referencedColumns: ["id", "assessment_version_id"]
          },
        ]
      }
      assessment_counselor_preferences: {
        Row: {
          assessment_id: string
          counselor_profile_id: string
          session_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          assessment_id: string
          counselor_profile_id: string
          session_id: string
          updated_at?: string
        }
        Update: {
          assessment_id?: string
          counselor_profile_id?: string
          session_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "assessment_counselor_preferences_assessment_id_fkey"
            columns: ["assessment_id"]
            isOneToOne: false
            referencedRelation: "assessment_definitions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assessment_counselor_preferences_counselor_profile_id_fkey"
            columns: ["counselor_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assessment_counselor_preferences_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      assessment_definitions: {
        Row: {
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          slug: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          slug: string
          title: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          slug?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "assessment_definitions_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      assessment_documents: {
        Row: {
          content_type: string
          counseling_case_id: string
          created_at: string
          document_slot: string
          file_name: string
          id: string
          object_path: string
          profile_id: string | null
          size_bytes: number
          uploaded_by: string
        }
        ComputedFields: never
        Insert: {
          content_type: string
          counseling_case_id: string
          created_at?: string
          document_slot: string
          file_name: string
          id?: string
          object_path: string
          profile_id?: string | null
          size_bytes: number
          uploaded_by: string
        }
        Update: {
          content_type?: string
          counseling_case_id?: string
          created_at?: string
          document_slot?: string
          file_name?: string
          id?: string
          object_path?: string
          profile_id?: string | null
          size_bytes?: number
          uploaded_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "assessment_documents_counseling_case_id_fkey"
            columns: ["counseling_case_id"]
            isOneToOne: false
            referencedRelation: "counseling_cases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assessment_documents_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assessment_documents_uploaded_by_fkey"
            columns: ["uploaded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      assessment_participant_assignments: {
        Row: {
          assessment_schedule_id: string
          assigned_at: string
          counseling_case_id: string
          id: string
          profile_id: string
        }
        ComputedFields: never
        Insert: {
          assessment_schedule_id: string
          assigned_at?: string
          counseling_case_id: string
          id?: string
          profile_id: string
        }
        Update: {
          assessment_schedule_id?: string
          assigned_at?: string
          counseling_case_id?: string
          id?: string
          profile_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "assessment_participant_assignments_counseling_case_id_fkey"
            columns: ["counseling_case_id"]
            isOneToOne: false
            referencedRelation: "counseling_cases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assessment_participant_assignments_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assessment_participant_assignments_schedule_case_fk"
            columns: ["assessment_schedule_id", "counseling_case_id"]
            isOneToOne: false
            referencedRelation: "assessment_case_schedules"
            referencedColumns: ["id", "counseling_case_id"]
          },
        ]
      }
      assessment_questions: {
        Row: {
          assessment_version_id: string
          id: string
          position: number
          prompt: string
        }
        ComputedFields: never
        Insert: {
          assessment_version_id: string
          id?: string
          position: number
          prompt: string
        }
        Update: {
          assessment_version_id?: string
          id?: string
          position?: number
          prompt?: string
        }
        Relationships: [
          {
            foreignKeyName: "assessment_questions_assessment_version_id_fkey"
            columns: ["assessment_version_id"]
            isOneToOne: false
            referencedRelation: "assessment_versions"
            referencedColumns: ["id"]
          },
        ]
      }
      assessment_responses: {
        Row: {
          attempt_id: string
          choice_id: string
          profile_id: string
          question_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          attempt_id: string
          choice_id: string
          profile_id: string
          question_id: string
          updated_at?: string
        }
        Update: {
          attempt_id?: string
          choice_id?: string
          profile_id?: string
          question_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "assessment_responses_attempt_profile_fk"
            columns: ["attempt_id", "profile_id"]
            isOneToOne: false
            referencedRelation: "assessment_attempts"
            referencedColumns: ["id", "profile_id"]
          },
          {
            foreignKeyName: "assessment_responses_choice_question_fk"
            columns: ["choice_id", "question_id"]
            isOneToOne: false
            referencedRelation: "assessment_choices"
            referencedColumns: ["id", "question_id"]
          },
          {
            foreignKeyName: "assessment_responses_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "assessment_questions"
            referencedColumns: ["id"]
          },
        ]
      }
      assessment_system_defaults: {
        Row: {
          assessment_id: string
          session_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          assessment_id: string
          session_id: string
          updated_at?: string
        }
        Update: {
          assessment_id?: string
          session_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "assessment_system_defaults_assessment_id_fkey"
            columns: ["assessment_id"]
            isOneToOne: true
            referencedRelation: "assessment_definitions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assessment_system_defaults_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      assessment_versions: {
        Row: {
          assessment_id: string
          created_at: string
          created_by: string | null
          id: string
          published_at: string | null
          status: Database["public"]["Enums"]["assessment_version_status"]
          version_number: number
        }
        ComputedFields: never
        Insert: {
          assessment_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          published_at?: string | null
          status?: Database["public"]["Enums"]["assessment_version_status"]
          version_number: number
        }
        Update: {
          assessment_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          published_at?: string | null
          status?: Database["public"]["Enums"]["assessment_version_status"]
          version_number?: number
        }
        Relationships: [
          {
            foreignKeyName: "assessment_versions_assessment_id_fkey"
            columns: ["assessment_id"]
            isOneToOne: false
            referencedRelation: "assessment_definitions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assessment_versions_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_events: {
        Row: {
          actor_id: string | null
          details: NonNullable<Json>
          entity_id: string
          entity_type: string
          event_type: string
          id: number
          occurred_at: string
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          details?: NonNullable<Json>
          entity_id: string
          entity_type: string
          event_type: string
          id?: never
          occurred_at?: string
        }
        Update: {
          actor_id?: string | null
          details?: NonNullable<Json>
          entity_id?: string
          entity_type?: string
          event_type?: string
          id?: never
          occurred_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "audit_events_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      campus_lead_assignments: {
        Row: {
          assigned_by: string | null
          campus_id: string
          created_at: string
          ended_at: string | null
          id: string
          profile_id: string
          started_at: string
        }
        ComputedFields: never
        Insert: {
          assigned_by?: string | null
          campus_id: string
          created_at?: string
          ended_at?: string | null
          id?: string
          profile_id: string
          started_at?: string
        }
        Update: {
          assigned_by?: string | null
          campus_id?: string
          created_at?: string
          ended_at?: string | null
          id?: string
          profile_id?: string
          started_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "campus_lead_assignments_assigned_by_fkey"
            columns: ["assigned_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campus_lead_assignments_campus_id_fkey"
            columns: ["campus_id"]
            isOneToOne: false
            referencedRelation: "campuses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campus_lead_assignments_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      campus_lead_coach_assignments: {
        Row: {
          assigned_by: string
          campus_lead_group_id: string
          coach_group_id: string
          created_at: string
          ended_at: string | null
          id: string
          started_at: string
        }
        ComputedFields: never
        Insert: {
          assigned_by: string
          campus_lead_group_id: string
          coach_group_id: string
          created_at?: string
          ended_at?: string | null
          id?: string
          started_at?: string
        }
        Update: {
          assigned_by?: string
          campus_lead_group_id?: string
          coach_group_id?: string
          created_at?: string
          ended_at?: string | null
          id?: string
          started_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "campus_lead_coach_assignments_assigned_by_fkey"
            columns: ["assigned_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campus_lead_coach_assignments_campus_lead_group_id_fkey"
            columns: ["campus_lead_group_id"]
            isOneToOne: false
            referencedRelation: "groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campus_lead_coach_assignments_coach_group_id_fkey"
            columns: ["coach_group_id"]
            isOneToOne: false
            referencedRelation: "groups"
            referencedColumns: ["id"]
          },
        ]
      }
      campus_lead_counselor_assignments: {
        Row: {
          assigned_by: string
          campus_lead_group_id: string
          counselor_group_id: string
          created_at: string
          ended_at: string | null
          id: string
          started_at: string
        }
        ComputedFields: never
        Insert: {
          assigned_by: string
          campus_lead_group_id: string
          counselor_group_id: string
          created_at?: string
          ended_at?: string | null
          id?: string
          started_at?: string
        }
        Update: {
          assigned_by?: string
          campus_lead_group_id?: string
          counselor_group_id?: string
          created_at?: string
          ended_at?: string | null
          id?: string
          started_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "campus_lead_counselor_assignments_assigned_by_fkey"
            columns: ["assigned_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campus_lead_counselor_assignments_campus_lead_group_id_fkey"
            columns: ["campus_lead_group_id"]
            isOneToOne: false
            referencedRelation: "groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campus_lead_counselor_assignments_counselor_group_id_fkey"
            columns: ["counselor_group_id"]
            isOneToOne: false
            referencedRelation: "groups"
            referencedColumns: ["id"]
          },
        ]
      }
      campuses: {
        Row: {
          active: boolean
          code: string
          created_at: string
          id: string
          name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          code: string
          created_at?: string
          id?: string
          name: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          code?: string
          created_at?: string
          id?: string
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
      case_assignments: {
        Row: {
          assigned_by: string
          assigned_group_id: string | null
          assigned_profile_id: string | null
          assignment_type: Database["public"]["Enums"]["case_assignment_type"]
          counseling_case_id: string
          created_at: string
          end_reason: string | null
          ended_at: string | null
          id: string
          started_at: string
        }
        ComputedFields: never
        Insert: {
          assigned_by: string
          assigned_group_id?: string | null
          assigned_profile_id?: string | null
          assignment_type: Database["public"]["Enums"]["case_assignment_type"]
          counseling_case_id: string
          created_at?: string
          end_reason?: string | null
          ended_at?: string | null
          id?: string
          started_at?: string
        }
        Update: {
          assigned_by?: string
          assigned_group_id?: string | null
          assigned_profile_id?: string | null
          assignment_type?: Database["public"]["Enums"]["case_assignment_type"]
          counseling_case_id?: string
          created_at?: string
          end_reason?: string | null
          ended_at?: string | null
          id?: string
          started_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "case_assignments_assigned_by_fkey"
            columns: ["assigned_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "case_assignments_assigned_group_id_fkey"
            columns: ["assigned_group_id"]
            isOneToOne: false
            referencedRelation: "groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "case_assignments_assigned_profile_id_fkey"
            columns: ["assigned_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "case_assignments_counseling_case_id_fkey"
            columns: ["counseling_case_id"]
            isOneToOne: false
            referencedRelation: "counseling_cases"
            referencedColumns: ["id"]
          },
        ]
      }
      case_session_counselor_material_snapshots: {
        Row: {
          captured_at: string
          case_session_id: string
          pages: NonNullable<Json>
          source_version_id: string
        }
        ComputedFields: never
        Insert: {
          captured_at?: string
          case_session_id: string
          pages: NonNullable<Json>
          source_version_id: string
        }
        Update: {
          captured_at?: string
          case_session_id?: string
          pages?: NonNullable<Json>
          source_version_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "case_session_counselor_material_snapshot_source_version_id_fkey"
            columns: ["source_version_id"]
            isOneToOne: false
            referencedRelation: "session_counselor_material_versions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "case_session_counselor_material_snapshots_case_session_id_fkey"
            columns: ["case_session_id"]
            isOneToOne: true
            referencedRelation: "case_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      case_session_material_blocks: {
        Row: {
          block_type: string
          case_session_id: string
          created_at: string
          description: string | null
          id: string
          position: number
          resource_category: string | null
          resource_id: string | null
          resource_version_id: string | null
          rich_text_content: Json | null
          source_block_id: string | null
          title: string | null
          url: string | null
        }
        ComputedFields: never
        Insert: {
          block_type: string
          case_session_id: string
          created_at?: string
          description?: string | null
          id?: string
          position: number
          resource_category?: string | null
          resource_id?: string | null
          resource_version_id?: string | null
          rich_text_content?: Json | null
          source_block_id?: string | null
          title?: string | null
          url?: string | null
        }
        Update: {
          block_type?: string
          case_session_id?: string
          created_at?: string
          description?: string | null
          id?: string
          position?: number
          resource_category?: string | null
          resource_id?: string | null
          resource_version_id?: string | null
          rich_text_content?: Json | null
          source_block_id?: string | null
          title?: string | null
          url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "case_session_material_blocks_case_session_id_fkey"
            columns: ["case_session_id"]
            isOneToOne: false
            referencedRelation: "case_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "case_session_material_blocks_resource_id_fkey"
            columns: ["resource_id"]
            isOneToOne: false
            referencedRelation: "resources"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "case_session_material_resource_version_fk"
            columns: ["resource_id", "resource_version_id"]
            isOneToOne: false
            referencedRelation: "resource_versions"
            referencedColumns: ["resource_id", "id"]
          },
        ]
      }
      case_session_meetings: {
        Row: {
          calendar_sequence: number
          cancelled_at: string | null
          cancelled_by: string | null
          case_session_id: string | null
          completed_at: string | null
          completed_by: string | null
          counseling_case_id: string
          created_at: string
          ends_at: string
          id: string
          location: string
          scheduled_by: string
          session_id: string | null
          starts_at: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          calendar_sequence?: number
          cancelled_at?: string | null
          cancelled_by?: string | null
          case_session_id?: string | null
          completed_at?: string | null
          completed_by?: string | null
          counseling_case_id: string
          created_at?: string
          ends_at: string
          id?: string
          location: string
          scheduled_by: string
          session_id?: string | null
          starts_at: string
          updated_at?: string
        }
        Update: {
          calendar_sequence?: number
          cancelled_at?: string | null
          cancelled_by?: string | null
          case_session_id?: string | null
          completed_at?: string | null
          completed_by?: string | null
          counseling_case_id?: string
          created_at?: string
          ends_at?: string
          id?: string
          location?: string
          scheduled_by?: string
          session_id?: string | null
          starts_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "case_session_meetings_cancelled_by_fkey"
            columns: ["cancelled_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "case_session_meetings_case_session_id_fkey"
            columns: ["case_session_id"]
            isOneToOne: false
            referencedRelation: "case_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "case_session_meetings_completed_by_fkey"
            columns: ["completed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "case_session_meetings_counseling_case_id_fkey"
            columns: ["counseling_case_id"]
            isOneToOne: false
            referencedRelation: "counseling_cases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "case_session_meetings_scheduled_by_fkey"
            columns: ["scheduled_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "case_session_meetings_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      case_sessions: {
        Row: {
          activated_at: string
          activated_by: string
          actual_sequence: number
          completed_at: string | null
          completed_by: string | null
          counseling_case_id: string
          created_at: string
          homework_assignment_revision_id: string | null
          homework_released_at: string | null
          id: string
          is_final: boolean
          material_released_at: string
          session_id: string
          status: Database["public"]["Enums"]["case_session_status"]
          template_sequence_number: number
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          activated_at: string
          activated_by: string
          actual_sequence: number
          completed_at?: string | null
          completed_by?: string | null
          counseling_case_id: string
          created_at?: string
          homework_assignment_revision_id?: string | null
          homework_released_at?: string | null
          id?: string
          is_final?: boolean
          material_released_at: string
          session_id: string
          status?: Database["public"]["Enums"]["case_session_status"]
          template_sequence_number: number
          title: string
          updated_at?: string
        }
        Update: {
          activated_at?: string
          activated_by?: string
          actual_sequence?: number
          completed_at?: string | null
          completed_by?: string | null
          counseling_case_id?: string
          created_at?: string
          homework_assignment_revision_id?: string | null
          homework_released_at?: string | null
          id?: string
          is_final?: boolean
          material_released_at?: string
          session_id?: string
          status?: Database["public"]["Enums"]["case_session_status"]
          template_sequence_number?: number
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "case_sessions_activated_by_fkey"
            columns: ["activated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "case_sessions_completed_by_fkey"
            columns: ["completed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "case_sessions_counseling_case_id_fkey"
            columns: ["counseling_case_id"]
            isOneToOne: false
            referencedRelation: "counseling_cases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "case_sessions_homework_assignment_revision_id_fkey"
            columns: ["homework_assignment_revision_id"]
            isOneToOne: false
            referencedRelation: "homework_assignment_revisions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "case_sessions_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      case_status_history: {
        Row: {
          changed_at: string
          changed_by: string | null
          counseling_case_id: string
          from_status: Database["public"]["Enums"]["case_status"] | null
          id: number
          reason: string | null
          to_status: Database["public"]["Enums"]["case_status"]
        }
        ComputedFields: never
        Insert: {
          changed_at?: string
          changed_by?: string | null
          counseling_case_id: string
          from_status?: Database["public"]["Enums"]["case_status"] | null
          id?: never
          reason?: string | null
          to_status: Database["public"]["Enums"]["case_status"]
        }
        Update: {
          changed_at?: string
          changed_by?: string | null
          counseling_case_id?: string
          from_status?: Database["public"]["Enums"]["case_status"] | null
          id?: never
          reason?: string | null
          to_status?: Database["public"]["Enums"]["case_status"]
        }
        Relationships: [
          {
            foreignKeyName: "case_status_history_changed_by_fkey"
            columns: ["changed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "case_status_history_counseling_case_id_fkey"
            columns: ["counseling_case_id"]
            isOneToOne: false
            referencedRelation: "counseling_cases"
            referencedColumns: ["id"]
          },
        ]
      }
      counseling_cases: {
        Row: {
          campus_id: string | null
          closed_at: string | null
          couple_group_id: string
          created_at: string
          created_by: string | null
          id: string
          requested_at: string
          status: Database["public"]["Enums"]["case_status"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          campus_id?: string | null
          closed_at?: string | null
          couple_group_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          requested_at?: string
          status?: Database["public"]["Enums"]["case_status"]
          updated_at?: string
        }
        Update: {
          campus_id?: string | null
          closed_at?: string | null
          couple_group_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          requested_at?: string
          status?: Database["public"]["Enums"]["case_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "counseling_cases_campus_id_fkey"
            columns: ["campus_id"]
            isOneToOne: false
            referencedRelation: "campuses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "counseling_cases_couple_group_id_fkey"
            columns: ["couple_group_id"]
            isOneToOne: true
            referencedRelation: "groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "counseling_cases_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      global_reminder_settings: {
        Row: {
          homework_enabled: boolean
          homework_hours_before: number
          id: string
          intake_invited_onboarding_hours: number
          intake_ready_for_review_hours: number
          intake_ready_to_invite_hours: number
          intake_under_review_hours: number
          meeting_enabled: boolean
          meeting_hours_before: number
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          homework_enabled?: boolean
          homework_hours_before?: number
          id?: string
          intake_invited_onboarding_hours?: number
          intake_ready_for_review_hours?: number
          intake_ready_to_invite_hours?: number
          intake_under_review_hours?: number
          meeting_enabled?: boolean
          meeting_hours_before?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          homework_enabled?: boolean
          homework_hours_before?: number
          id?: string
          intake_invited_onboarding_hours?: number
          intake_ready_for_review_hours?: number
          intake_ready_to_invite_hours?: number
          intake_under_review_hours?: number
          meeting_enabled?: boolean
          meeting_hours_before?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "global_reminder_settings_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      group_members: {
        Row: {
          created_at: string
          ended_at: string | null
          group_id: string
          id: string
          joined_at: string
          member_position: number | null
          profile_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          ended_at?: string | null
          group_id: string
          id?: string
          joined_at?: string
          member_position?: number | null
          profile_id: string
        }
        Update: {
          created_at?: string
          ended_at?: string | null
          group_id?: string
          id?: string
          joined_at?: string
          member_position?: number | null
          profile_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "group_members_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "group_members_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      groups: {
        Row: {
          accepting_new_couples: boolean
          active: boolean
          campus_id: string | null
          created_at: string
          group_type: Database["public"]["Enums"]["group_type"]
          id: string
          name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          accepting_new_couples?: boolean
          active?: boolean
          campus_id?: string | null
          created_at?: string
          group_type: Database["public"]["Enums"]["group_type"]
          id?: string
          name: string
          updated_at?: string
        }
        Update: {
          accepting_new_couples?: boolean
          active?: boolean
          campus_id?: string | null
          created_at?: string
          group_type?: Database["public"]["Enums"]["group_type"]
          id?: string
          name?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "groups_campus_id_fkey"
            columns: ["campus_id"]
            isOneToOne: false
            referencedRelation: "campuses"
            referencedColumns: ["id"]
          },
        ]
      }
      homework_answers: {
        Row: {
          answer_text: string
          answer_value: Json | null
          created_at: string
          homework_version_block_id: string
          id: string
          participant_progress_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          answer_text?: string
          answer_value?: Json | null
          created_at?: string
          homework_version_block_id: string
          id?: string
          participant_progress_id: string
          updated_at?: string
        }
        Update: {
          answer_text?: string
          answer_value?: Json | null
          created_at?: string
          homework_version_block_id?: string
          id?: string
          participant_progress_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "homework_answers_homework_version_block_id_fkey"
            columns: ["homework_version_block_id"]
            isOneToOne: false
            referencedRelation: "homework_version_blocks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "homework_answers_participant_progress_id_fkey"
            columns: ["participant_progress_id"]
            isOneToOne: false
            referencedRelation: "homework_participant_progress"
            referencedColumns: ["id"]
          },
        ]
      }
      homework_assignment_revisions: {
        Row: {
          created_at: string
          ended_at: string | null
          homework_assignment_id: string
          homework_version_id: string
          id: string
          started_at: string
          update_reason: string | null
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          ended_at?: string | null
          homework_assignment_id: string
          homework_version_id: string
          id?: string
          started_at?: string
          update_reason?: string | null
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          ended_at?: string | null
          homework_assignment_id?: string
          homework_version_id?: string
          id?: string
          started_at?: string
          update_reason?: string | null
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "homework_assignment_revisions_homework_assignment_id_fkey"
            columns: ["homework_assignment_id"]
            isOneToOne: false
            referencedRelation: "homework_assignments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "homework_assignment_revisions_homework_version_id_fkey"
            columns: ["homework_version_id"]
            isOneToOne: false
            referencedRelation: "homework_versions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "homework_assignment_revisions_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      homework_assignments: {
        Row: {
          assigned_at: string
          assigned_by: string
          counseling_case_id: string
          created_at: string
          homework_id: string
          id: string
          unassigned_at: string | null
          unassigned_by: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          assigned_at?: string
          assigned_by: string
          counseling_case_id: string
          created_at?: string
          homework_id: string
          id?: string
          unassigned_at?: string | null
          unassigned_by?: string | null
          updated_at?: string
        }
        Update: {
          assigned_at?: string
          assigned_by?: string
          counseling_case_id?: string
          created_at?: string
          homework_id?: string
          id?: string
          unassigned_at?: string | null
          unassigned_by?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "homework_assignments_assigned_by_fkey"
            columns: ["assigned_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "homework_assignments_counseling_case_id_fkey"
            columns: ["counseling_case_id"]
            isOneToOne: false
            referencedRelation: "counseling_cases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "homework_assignments_homework_id_fkey"
            columns: ["homework_id"]
            isOneToOne: false
            referencedRelation: "homeworks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "homework_assignments_unassigned_by_fkey"
            columns: ["unassigned_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      homework_audit_events: {
        Row: {
          actor_profile_id: string
          created_at: string
          event_type: string
          from_version_id: string | null
          homework_assignment_id: string | null
          homework_id: string
          id: string
          metadata: NonNullable<Json>
          to_version_id: string | null
        }
        ComputedFields: never
        Insert: {
          actor_profile_id: string
          created_at?: string
          event_type: string
          from_version_id?: string | null
          homework_assignment_id?: string | null
          homework_id: string
          id?: string
          metadata?: NonNullable<Json>
          to_version_id?: string | null
        }
        Update: {
          actor_profile_id?: string
          created_at?: string
          event_type?: string
          from_version_id?: string | null
          homework_assignment_id?: string | null
          homework_id?: string
          id?: string
          metadata?: NonNullable<Json>
          to_version_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "homework_audit_events_actor_profile_id_fkey"
            columns: ["actor_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "homework_audit_events_from_version_id_fkey"
            columns: ["from_version_id"]
            isOneToOne: false
            referencedRelation: "homework_versions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "homework_audit_events_homework_assignment_id_fkey"
            columns: ["homework_assignment_id"]
            isOneToOne: false
            referencedRelation: "homework_assignments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "homework_audit_events_homework_id_fkey"
            columns: ["homework_id"]
            isOneToOne: false
            referencedRelation: "homeworks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "homework_audit_events_to_version_id_fkey"
            columns: ["to_version_id"]
            isOneToOne: false
            referencedRelation: "homework_versions"
            referencedColumns: ["id"]
          },
        ]
      }
      homework_blocks: {
        Row: {
          created_at: string
          homework_id: string
          id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          homework_id: string
          id?: string
        }
        Update: {
          created_at?: string
          homework_id?: string
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "homework_blocks_homework_id_fkey"
            columns: ["homework_id"]
            isOneToOne: false
            referencedRelation: "homeworks"
            referencedColumns: ["id"]
          },
        ]
      }
      homework_completion_notification_attempts: {
        Row: {
          attempt_number: number | null
          cancellation_requested_at: string | null
          claim_sequence: number
          claim_token: string
          claimed_at: string
          completed_at: string | null
          created_at: string
          delivery_id: string | null
          error_category: string | null
          id: string
          is_manual_recovery: boolean
          lease_expires_at: string
          notification_id: string
          provider_event_id: string | null
          provider_idempotency_key: string
          provider_message_id: string | null
          recipient_assignment_id: string
          recipient_group_id: string
          recipient_profile_ids: string[]
          started_at: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          attempt_number?: number | null
          cancellation_requested_at?: string | null
          claim_sequence: number
          claim_token: string
          claimed_at?: string
          completed_at?: string | null
          created_at?: string
          delivery_id?: string | null
          error_category?: string | null
          id?: string
          is_manual_recovery?: boolean
          lease_expires_at: string
          notification_id: string
          provider_event_id?: string | null
          provider_idempotency_key: string
          provider_message_id?: string | null
          recipient_assignment_id: string
          recipient_group_id: string
          recipient_profile_ids: string[]
          started_at?: string | null
          status: string
        }
        Update: {
          attempt_number?: number | null
          cancellation_requested_at?: string | null
          claim_sequence?: number
          claim_token?: string
          claimed_at?: string
          completed_at?: string | null
          created_at?: string
          delivery_id?: string | null
          error_category?: string | null
          id?: string
          is_manual_recovery?: boolean
          lease_expires_at?: string
          notification_id?: string
          provider_event_id?: string | null
          provider_idempotency_key?: string
          provider_message_id?: string | null
          recipient_assignment_id?: string
          recipient_group_id?: string
          recipient_profile_ids?: string[]
          started_at?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "homework_completion_attempt_delivery_cycle_fk"
            columns: ["notification_id", "delivery_id"]
            isOneToOne: false
            referencedRelation: "homework_completion_notification_deliveries"
            referencedColumns: ["notification_id", "id"]
          },
          {
            foreignKeyName: "homework_completion_notification_a_recipient_assignment_id_fkey"
            columns: ["recipient_assignment_id"]
            isOneToOne: false
            referencedRelation: "case_assignments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "homework_completion_notification_attemp_recipient_group_id_fkey"
            columns: ["recipient_group_id"]
            isOneToOne: false
            referencedRelation: "groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "homework_completion_notification_attempts_delivery_id_fkey"
            columns: ["delivery_id"]
            isOneToOne: false
            referencedRelation: "homework_completion_notification_deliveries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "homework_completion_notification_attempts_notification_id_fkey"
            columns: ["notification_id"]
            isOneToOne: false
            referencedRelation: "homework_completion_notifications"
            referencedColumns: ["id"]
          },
        ]
      }
      homework_completion_notification_deliveries: {
        Row: {
          attempt_count: number
          claim_sequence: number
          claim_token: string | null
          created_at: string
          id: string
          last_error_category: string | null
          lease_expires_at: string | null
          manual_recovery_pending: boolean
          manual_recovery_reserved_at: string | null
          manual_recovery_reserved_by: string | null
          manual_recovery_used_at: string | null
          manual_recovery_used_by: string | null
          next_attempt_at: string | null
          notification_id: string
          provider_idempotency_key: string
          provider_message_id: string | null
          recipient_assignment_id: string
          recipient_group_id: string
          recipient_profile_id: string
          status: string
          status_code: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          attempt_count?: number
          claim_sequence?: number
          claim_token?: string | null
          created_at?: string
          id?: string
          last_error_category?: string | null
          lease_expires_at?: string | null
          manual_recovery_pending?: boolean
          manual_recovery_reserved_at?: string | null
          manual_recovery_reserved_by?: string | null
          manual_recovery_used_at?: string | null
          manual_recovery_used_by?: string | null
          next_attempt_at?: string | null
          notification_id: string
          provider_idempotency_key: string
          provider_message_id?: string | null
          recipient_assignment_id: string
          recipient_group_id: string
          recipient_profile_id: string
          status: string
          status_code?: string | null
          updated_at?: string
        }
        Update: {
          attempt_count?: number
          claim_sequence?: number
          claim_token?: string | null
          created_at?: string
          id?: string
          last_error_category?: string | null
          lease_expires_at?: string | null
          manual_recovery_pending?: boolean
          manual_recovery_reserved_at?: string | null
          manual_recovery_reserved_by?: string | null
          manual_recovery_used_at?: string | null
          manual_recovery_used_by?: string | null
          next_attempt_at?: string | null
          notification_id?: string
          provider_idempotency_key?: string
          provider_message_id?: string | null
          recipient_assignment_id?: string
          recipient_group_id?: string
          recipient_profile_id?: string
          status?: string
          status_code?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "homework_completion_notificat_manual_recovery_reserved_by_fkey1"
            columns: ["manual_recovery_reserved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "homework_completion_notification_d_manual_recovery_used_by_fkey"
            columns: ["manual_recovery_used_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "homework_completion_notification_d_recipient_assignment_id_fkey"
            columns: ["recipient_assignment_id"]
            isOneToOne: false
            referencedRelation: "case_assignments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "homework_completion_notification_deli_recipient_profile_id_fkey"
            columns: ["recipient_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "homework_completion_notification_delive_recipient_group_id_fkey"
            columns: ["recipient_group_id"]
            isOneToOne: false
            referencedRelation: "groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "homework_completion_notification_deliverie_notification_id_fkey"
            columns: ["notification_id"]
            isOneToOne: false
            referencedRelation: "homework_completion_notifications"
            referencedColumns: ["id"]
          },
        ]
      }
      homework_completion_notification_events: {
        Row: {
          actor_profile_id: string | null
          attempt_number: number
          created_at: string
          delivery_id: string | null
          detail_code: string | null
          event_type: string
          id: number
          notification_id: string
          provider_event_id: string | null
          resulting_status: string
        }
        ComputedFields: never
        Insert: {
          actor_profile_id?: string | null
          attempt_number?: number
          created_at?: string
          delivery_id?: string | null
          detail_code?: string | null
          event_type: string
          id?: never
          notification_id: string
          provider_event_id?: string | null
          resulting_status: string
        }
        Update: {
          actor_profile_id?: string | null
          attempt_number?: number
          created_at?: string
          delivery_id?: string | null
          detail_code?: string | null
          event_type?: string
          id?: never
          notification_id?: string
          provider_event_id?: string | null
          resulting_status?: string
        }
        Relationships: [
          {
            foreignKeyName: "homework_completion_notification_events_actor_profile_id_fkey"
            columns: ["actor_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "homework_completion_notification_events_delivery_id_fkey"
            columns: ["delivery_id"]
            isOneToOne: false
            referencedRelation: "homework_completion_notification_deliveries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "homework_completion_notification_events_notification_id_fkey"
            columns: ["notification_id"]
            isOneToOne: false
            referencedRelation: "homework_completion_notifications"
            referencedColumns: ["id"]
          },
        ]
      }
      homework_completion_notification_payloads: {
        Row: {
          created_at: string
          delivery_id: string | null
          first_provider_started_at: string | null
          id: string
          idempotency_cutoff_at: string | null
          notification_id: string
          payload_kind: string
          payload_version: number
          provider_idempotency_key: string
          provider_payload: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          delivery_id?: string | null
          first_provider_started_at?: string | null
          id?: string
          idempotency_cutoff_at?: string | null
          notification_id: string
          payload_kind: string
          payload_version?: number
          provider_idempotency_key: string
          provider_payload: NonNullable<Json>
        }
        Update: {
          created_at?: string
          delivery_id?: string | null
          first_provider_started_at?: string | null
          id?: string
          idempotency_cutoff_at?: string | null
          notification_id?: string
          payload_kind?: string
          payload_version?: number
          provider_idempotency_key?: string
          provider_payload?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "homework_completion_notification_payloads_delivery_id_fkey"
            columns: ["delivery_id"]
            isOneToOne: false
            referencedRelation: "homework_completion_notification_deliveries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "homework_completion_notification_payloads_notification_id_fkey"
            columns: ["notification_id"]
            isOneToOne: false
            referencedRelation: "homework_completion_notifications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "homework_completion_payload_delivery_cycle_fk"
            columns: ["notification_id", "delivery_id"]
            isOneToOne: false
            referencedRelation: "homework_completion_notification_deliveries"
            referencedColumns: ["notification_id", "id"]
          },
        ]
      }
      homework_completion_notification_provider_evidence: {
        Row: {
          attempt_id: string
          error_category: string | null
          event_id: string | null
          evidence_identifier: string
          id: number
          message_id: string | null
          outcome: string
          provider_name: string
          received_at: string
        }
        ComputedFields: never
        Insert: {
          attempt_id: string
          error_category?: string | null
          event_id?: string | null
          evidence_identifier: string
          id?: never
          message_id?: string | null
          outcome: string
          provider_name: string
          received_at?: string
        }
        Update: {
          attempt_id?: string
          error_category?: string | null
          event_id?: string | null
          evidence_identifier?: string
          id?: never
          message_id?: string | null
          outcome?: string
          provider_name?: string
          received_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "homework_completion_notification_provider_evide_attempt_id_fkey"
            columns: ["attempt_id"]
            isOneToOne: false
            referencedRelation: "homework_completion_notification_attempts"
            referencedColumns: ["id"]
          },
        ]
      }
      homework_completion_notifications: {
        Row: {
          assignment_revision_id: string
          attempt_count: number
          case_session_id: string
          claim_sequence: number
          claim_token: string | null
          completed_at: string
          completion_cycle: number
          counseling_case_id: string
          created_at: string
          delivered_at: string | null
          id: string
          last_error_category: string | null
          lease_expires_at: string | null
          manual_recovery_idempotency_key: string | null
          manual_recovery_pending: boolean
          manual_recovery_recipient_assignment_id: string | null
          manual_recovery_recipient_group_id: string | null
          manual_recovery_recipient_profile_ids: string[]
          manual_recovery_reserved_at: string | null
          manual_recovery_reserved_by: string | null
          manual_recovery_used_at: string | null
          manual_recovery_used_by: string | null
          next_attempt_at: string | null
          partner_progress_ids: string[]
          provider_idempotency_key: string
          provider_message_id: string | null
          recipient_assignment_id: string | null
          recipient_group_id: string | null
          recipient_profile_ids: string[]
          sent_at: string | null
          status: string
          status_code: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          assignment_revision_id: string
          attempt_count?: number
          case_session_id: string
          claim_sequence?: number
          claim_token?: string | null
          completed_at?: string
          completion_cycle: number
          counseling_case_id: string
          created_at?: string
          delivered_at?: string | null
          id?: string
          last_error_category?: string | null
          lease_expires_at?: string | null
          manual_recovery_idempotency_key?: string | null
          manual_recovery_pending?: boolean
          manual_recovery_recipient_assignment_id?: string | null
          manual_recovery_recipient_group_id?: string | null
          manual_recovery_recipient_profile_ids?: string[]
          manual_recovery_reserved_at?: string | null
          manual_recovery_reserved_by?: string | null
          manual_recovery_used_at?: string | null
          manual_recovery_used_by?: string | null
          next_attempt_at?: string | null
          partner_progress_ids: string[]
          provider_idempotency_key: string
          provider_message_id?: string | null
          recipient_assignment_id?: string | null
          recipient_group_id?: string | null
          recipient_profile_ids?: string[]
          sent_at?: string | null
          status: string
          status_code?: string | null
          updated_at?: string
        }
        Update: {
          assignment_revision_id?: string
          attempt_count?: number
          case_session_id?: string
          claim_sequence?: number
          claim_token?: string | null
          completed_at?: string
          completion_cycle?: number
          counseling_case_id?: string
          created_at?: string
          delivered_at?: string | null
          id?: string
          last_error_category?: string | null
          lease_expires_at?: string | null
          manual_recovery_idempotency_key?: string | null
          manual_recovery_pending?: boolean
          manual_recovery_recipient_assignment_id?: string | null
          manual_recovery_recipient_group_id?: string | null
          manual_recovery_recipient_profile_ids?: string[]
          manual_recovery_reserved_at?: string | null
          manual_recovery_reserved_by?: string | null
          manual_recovery_used_at?: string | null
          manual_recovery_used_by?: string | null
          next_attempt_at?: string | null
          partner_progress_ids?: string[]
          provider_idempotency_key?: string
          provider_message_id?: string | null
          recipient_assignment_id?: string | null
          recipient_group_id?: string | null
          recipient_profile_ids?: string[]
          sent_at?: string | null
          status?: string
          status_code?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "homework_completion_notificat_manual_recovery_recipient_as_fkey"
            columns: ["manual_recovery_recipient_assignment_id"]
            isOneToOne: false
            referencedRelation: "case_assignments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "homework_completion_notificat_manual_recovery_recipient_gr_fkey"
            columns: ["manual_recovery_recipient_group_id"]
            isOneToOne: false
            referencedRelation: "groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "homework_completion_notificati_manual_recovery_reserved_by_fkey"
            columns: ["manual_recovery_reserved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "homework_completion_notifications_assignment_revision_id_fkey"
            columns: ["assignment_revision_id"]
            isOneToOne: false
            referencedRelation: "homework_assignment_revisions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "homework_completion_notifications_case_session_id_fkey"
            columns: ["case_session_id"]
            isOneToOne: false
            referencedRelation: "case_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "homework_completion_notifications_counseling_case_id_fkey"
            columns: ["counseling_case_id"]
            isOneToOne: false
            referencedRelation: "counseling_cases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "homework_completion_notifications_manual_recovery_used_by_fkey"
            columns: ["manual_recovery_used_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "homework_completion_notifications_recipient_assignment_id_fkey"
            columns: ["recipient_assignment_id"]
            isOneToOne: false
            referencedRelation: "case_assignments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "homework_completion_notifications_recipient_group_id_fkey"
            columns: ["recipient_group_id"]
            isOneToOne: false
            referencedRelation: "groups"
            referencedColumns: ["id"]
          },
        ]
      }
      homework_participant_progress: {
        Row: {
          assignment_revision_id: string
          created_at: string
          id: string
          profile_id: string
          reviewed_at: string | null
          status: Database["public"]["Enums"]["homework_progress_status"]
          submitted_at: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          assignment_revision_id: string
          created_at?: string
          id?: string
          profile_id: string
          reviewed_at?: string | null
          status?: Database["public"]["Enums"]["homework_progress_status"]
          submitted_at?: string | null
          updated_at?: string
        }
        Update: {
          assignment_revision_id?: string
          created_at?: string
          id?: string
          profile_id?: string
          reviewed_at?: string | null
          status?: Database["public"]["Enums"]["homework_progress_status"]
          submitted_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "homework_participant_progress_assignment_revision_id_fkey"
            columns: ["assignment_revision_id"]
            isOneToOne: false
            referencedRelation: "homework_assignment_revisions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "homework_participant_progress_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      homework_version_blocks: {
        Row: {
          block_type: string
          created_at: string
          description: string | null
          homework_block_id: string
          homework_version_id: string
          id: string
          is_required: boolean
          page_id: string | null
          position: number
          question_choices: Json | null
          rich_text_content: Json | null
          title: string | null
          updated_at: string
          url: string | null
        }
        ComputedFields: never
        Insert: {
          block_type: string
          created_at?: string
          description?: string | null
          homework_block_id: string
          homework_version_id: string
          id?: string
          is_required?: boolean
          page_id?: string | null
          position: number
          question_choices?: Json | null
          rich_text_content?: Json | null
          title?: string | null
          updated_at?: string
          url?: string | null
        }
        Update: {
          block_type?: string
          created_at?: string
          description?: string | null
          homework_block_id?: string
          homework_version_id?: string
          id?: string
          is_required?: boolean
          page_id?: string | null
          position?: number
          question_choices?: Json | null
          rich_text_content?: Json | null
          title?: string | null
          updated_at?: string
          url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "homework_version_blocks_homework_block_id_fkey"
            columns: ["homework_block_id"]
            isOneToOne: false
            referencedRelation: "homework_blocks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "homework_version_blocks_homework_version_id_fkey"
            columns: ["homework_version_id"]
            isOneToOne: false
            referencedRelation: "homework_versions"
            referencedColumns: ["id"]
          },
        ]
      }
      homework_versions: {
        Row: {
          based_on_version_id: string | null
          created_at: string
          created_by: string
          homework_id: string
          id: string
          page_manifest: Json | null
          published_at: string | null
          status: Database["public"]["Enums"]["homework_version_status"]
          updated_at: string
          version_number: number | null
        }
        ComputedFields: never
        Insert: {
          based_on_version_id?: string | null
          created_at?: string
          created_by: string
          homework_id: string
          id?: string
          page_manifest?: Json | null
          published_at?: string | null
          status?: Database["public"]["Enums"]["homework_version_status"]
          updated_at?: string
          version_number?: number | null
        }
        Update: {
          based_on_version_id?: string | null
          created_at?: string
          created_by?: string
          homework_id?: string
          id?: string
          page_manifest?: Json | null
          published_at?: string | null
          status?: Database["public"]["Enums"]["homework_version_status"]
          updated_at?: string
          version_number?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "homework_versions_based_on_version_id_fkey"
            columns: ["based_on_version_id"]
            isOneToOne: false
            referencedRelation: "homework_versions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "homework_versions_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "homework_versions_homework_id_fkey"
            columns: ["homework_id"]
            isOneToOne: false
            referencedRelation: "homeworks"
            referencedColumns: ["id"]
          },
        ]
      }
      homeworks: {
        Row: {
          created_at: string
          id: string
          session_id: string
          updated_at: string
          withdrawn_at: string | null
          withdrawn_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          session_id: string
          updated_at?: string
          withdrawn_at?: string | null
          withdrawn_by?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          session_id?: string
          updated_at?: string
          withdrawn_at?: string | null
          withdrawn_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "homeworks_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: true
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "homeworks_withdrawn_by_fkey"
            columns: ["withdrawn_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      in_app_notifications: {
        Row: {
          case_session_id: string | null
          created_at: string
          id: string
          intake_request_id: string | null
          message: string
          notification_type: string
          read_at: string | null
          recipient_profile_id: string
          title: string
        }
        ComputedFields: never
        Insert: {
          case_session_id?: string | null
          created_at?: string
          id?: string
          intake_request_id?: string | null
          message: string
          notification_type: string
          read_at?: string | null
          recipient_profile_id: string
          title: string
        }
        Update: {
          case_session_id?: string | null
          created_at?: string
          id?: string
          intake_request_id?: string | null
          message?: string
          notification_type?: string
          read_at?: string | null
          recipient_profile_id?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "in_app_notifications_case_session_id_fkey"
            columns: ["case_session_id"]
            isOneToOne: false
            referencedRelation: "case_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "in_app_notifications_intake_request_id_fkey"
            columns: ["intake_request_id"]
            isOneToOne: false
            referencedRelation: "intake_requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "in_app_notifications_recipient_profile_id_fkey"
            columns: ["recipient_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      intake_note_revisions: {
        Row: {
          action: string
          actor_name: string
          actor_profile_id: string
          actor_role: Database["public"]["Enums"]["app_role"]
          body: string
          created_at: string
          id: number
          intake_request_id: string
          note_author_name: string
          note_author_profile_id: string
          note_author_role: Database["public"]["Enums"]["app_role"]
          note_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_name: string
          actor_profile_id: string
          actor_role: Database["public"]["Enums"]["app_role"]
          body: string
          created_at?: string
          id?: never
          intake_request_id: string
          note_author_name: string
          note_author_profile_id: string
          note_author_role: Database["public"]["Enums"]["app_role"]
          note_id: string
        }
        Update: {
          action?: string
          actor_name?: string
          actor_profile_id?: string
          actor_role?: Database["public"]["Enums"]["app_role"]
          body?: string
          created_at?: string
          id?: never
          intake_request_id?: string
          note_author_name?: string
          note_author_profile_id?: string
          note_author_role?: Database["public"]["Enums"]["app_role"]
          note_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "intake_note_revisions_intake_request_id_fkey"
            columns: ["intake_request_id"]
            isOneToOne: false
            referencedRelation: "intake_requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "intake_note_revisions_note_id_fkey"
            columns: ["note_id"]
            isOneToOne: false
            referencedRelation: "intake_notes"
            referencedColumns: ["id"]
          },
        ]
      }
      intake_notes: {
        Row: {
          author_name: string
          author_photo_path: string | null
          author_profile_id: string
          author_role: Database["public"]["Enums"]["app_role"]
          body: string
          campus_id: string
          created_at: string
          deleted_at: string | null
          deleted_by_profile_id: string | null
          edited_at: string | null
          id: string
          intake_request_id: string
          submission_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          author_name: string
          author_photo_path?: string | null
          author_profile_id: string
          author_role: Database["public"]["Enums"]["app_role"]
          body: string
          campus_id: string
          created_at?: string
          deleted_at?: string | null
          deleted_by_profile_id?: string | null
          edited_at?: string | null
          id?: string
          intake_request_id: string
          submission_id: string
          updated_at?: string
        }
        Update: {
          author_name?: string
          author_photo_path?: string | null
          author_profile_id?: string
          author_role?: Database["public"]["Enums"]["app_role"]
          body?: string
          campus_id?: string
          created_at?: string
          deleted_at?: string | null
          deleted_by_profile_id?: string | null
          edited_at?: string | null
          id?: string
          intake_request_id?: string
          submission_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "intake_notes_intake_request_id_fkey"
            columns: ["intake_request_id"]
            isOneToOne: false
            referencedRelation: "intake_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      intake_request_people: {
        Row: {
          city: string | null
          created_at: string
          email: string
          first_name: string
          gender: string | null
          id: string
          intake_request_id: string
          last_name: string
          person_position: Database["public"]["Enums"]["intake_request_person_position"]
          phone: string
          resonate_connections: NonNullable<Json>
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          city?: string | null
          created_at?: string
          email: string
          first_name: string
          gender?: string | null
          id?: string
          intake_request_id: string
          last_name: string
          person_position: Database["public"]["Enums"]["intake_request_person_position"]
          phone: string
          resonate_connections?: NonNullable<Json>
          updated_at?: string
        }
        Update: {
          city?: string | null
          created_at?: string
          email?: string
          first_name?: string
          gender?: string | null
          id?: string
          intake_request_id?: string
          last_name?: string
          person_position?: Database["public"]["Enums"]["intake_request_person_position"]
          phone?: string
          resonate_connections?: NonNullable<Json>
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "intake_request_people_intake_request_id_fkey"
            columns: ["intake_request_id"]
            isOneToOne: false
            referencedRelation: "intake_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      intake_request_status_history: {
        Row: {
          changed_at: string
          changed_by: string | null
          from_status:
            | Database["public"]["Enums"]["intake_request_status"]
            | null
          id: number
          intake_request_id: string
          note: string | null
          reason_code: string | null
          reason_detail: string | null
          to_status: Database["public"]["Enums"]["intake_request_status"]
        }
        ComputedFields: never
        Insert: {
          changed_at?: string
          changed_by?: string | null
          from_status?:
            | Database["public"]["Enums"]["intake_request_status"]
            | null
          id?: never
          intake_request_id: string
          note?: string | null
          reason_code?: string | null
          reason_detail?: string | null
          to_status: Database["public"]["Enums"]["intake_request_status"]
        }
        Update: {
          changed_at?: string
          changed_by?: string | null
          from_status?:
            | Database["public"]["Enums"]["intake_request_status"]
            | null
          id?: never
          intake_request_id?: string
          note?: string | null
          reason_code?: string | null
          reason_detail?: string | null
          to_status?: Database["public"]["Enums"]["intake_request_status"]
        }
        Relationships: [
          {
            foreignKeyName: "intake_request_status_history_changed_by_fkey"
            columns: ["changed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "intake_request_status_history_intake_request_id_fkey"
            columns: ["intake_request_id"]
            isOneToOne: false
            referencedRelation: "intake_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      intake_requests: {
        Row: {
          campus_id: string | null
          campus_other: string | null
          created_at: string
          currently_working_with_counselor: boolean
          goals: string
          id: string
          invited_group_id: string | null
          questions: string | null
          referral_source: string
          referral_source_other: string | null
          relationship_status: Database["public"]["Enums"]["intake_relationship_status"]
          requested_support: string[]
          status: Database["public"]["Enums"]["intake_request_status"]
          submitted_at: string
          updated_at: string
          wedding_date: string | null
        }
        ComputedFields: never
        Insert: {
          campus_id?: string | null
          campus_other?: string | null
          created_at?: string
          currently_working_with_counselor: boolean
          goals: string
          id?: string
          invited_group_id?: string | null
          questions?: string | null
          referral_source: string
          referral_source_other?: string | null
          relationship_status: Database["public"]["Enums"]["intake_relationship_status"]
          requested_support: string[]
          status?: Database["public"]["Enums"]["intake_request_status"]
          submitted_at?: string
          updated_at?: string
          wedding_date?: string | null
        }
        Update: {
          campus_id?: string | null
          campus_other?: string | null
          created_at?: string
          currently_working_with_counselor?: boolean
          goals?: string
          id?: string
          invited_group_id?: string | null
          questions?: string | null
          referral_source?: string
          referral_source_other?: string | null
          relationship_status?: Database["public"]["Enums"]["intake_relationship_status"]
          requested_support?: string[]
          status?: Database["public"]["Enums"]["intake_request_status"]
          submitted_at?: string
          updated_at?: string
          wedding_date?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "intake_requests_campus_id_fkey"
            columns: ["campus_id"]
            isOneToOne: false
            referencedRelation: "campuses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "intake_requests_invited_group_id_fkey"
            columns: ["invited_group_id"]
            isOneToOne: true
            referencedRelation: "groups"
            referencedColumns: ["id"]
          },
        ]
      }
      invitations: {
        Row: {
          accepted_at: string | null
          auth_user_id: string | null
          campus_id: string
          created_at: string
          delivery_attempt_count: number
          delivery_error_category: string | null
          email: string
          expires_at: string | null
          first_name: string
          gender: string | null
          group_id: string | null
          id: string
          intended_role: Database["public"]["Enums"]["app_role"]
          invited_by: string
          last_delivery_attempt_at: string | null
          last_delivery_succeeded_at: string | null
          last_name: string
          last_sent_at: string | null
          member_position: number | null
          phone: string | null
          resend_count: number
          revoked_at: string | null
          sent_at: string | null
          status: Database["public"]["Enums"]["invitation_status"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string | null
          auth_user_id?: string | null
          campus_id: string
          created_at?: string
          delivery_attempt_count?: number
          delivery_error_category?: string | null
          email: string
          expires_at?: string | null
          first_name?: string
          gender?: string | null
          group_id?: string | null
          id?: string
          intended_role: Database["public"]["Enums"]["app_role"]
          invited_by: string
          last_delivery_attempt_at?: string | null
          last_delivery_succeeded_at?: string | null
          last_name?: string
          last_sent_at?: string | null
          member_position?: number | null
          phone?: string | null
          resend_count?: number
          revoked_at?: string | null
          sent_at?: string | null
          status?: Database["public"]["Enums"]["invitation_status"]
          updated_at?: string
        }
        Update: {
          accepted_at?: string | null
          auth_user_id?: string | null
          campus_id?: string
          created_at?: string
          delivery_attempt_count?: number
          delivery_error_category?: string | null
          email?: string
          expires_at?: string | null
          first_name?: string
          gender?: string | null
          group_id?: string | null
          id?: string
          intended_role?: Database["public"]["Enums"]["app_role"]
          invited_by?: string
          last_delivery_attempt_at?: string | null
          last_delivery_succeeded_at?: string | null
          last_name?: string
          last_sent_at?: string | null
          member_position?: number | null
          phone?: string | null
          resend_count?: number
          revoked_at?: string | null
          sent_at?: string | null
          status?: Database["public"]["Enums"]["invitation_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "invitations_campus_id_fkey"
            columns: ["campus_id"]
            isOneToOne: false
            referencedRelation: "campuses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invitations_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invitations_invited_by_fkey"
            columns: ["invited_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      manual_onboarding_reminder_deliveries: {
        Row: {
          claim_token: string | null
          claimed_at: string | null
          created_at: string
          error_category: string | null
          finished_at: string | null
          id: string
          profile_id: string
          provider_message_id: string | null
          recipient_email: string
          requested_by: string
          sent_at: string | null
          state: string
        }
        ComputedFields: never
        Insert: {
          claim_token?: string | null
          claimed_at?: string | null
          created_at?: string
          error_category?: string | null
          finished_at?: string | null
          id?: string
          profile_id: string
          provider_message_id?: string | null
          recipient_email: string
          requested_by: string
          sent_at?: string | null
          state?: string
        }
        Update: {
          claim_token?: string | null
          claimed_at?: string | null
          created_at?: string
          error_category?: string | null
          finished_at?: string | null
          id?: string
          profile_id?: string
          provider_message_id?: string | null
          recipient_email?: string
          requested_by?: string
          sent_at?: string | null
          state?: string
        }
        Relationships: [
          {
            foreignKeyName: "manual_onboarding_reminder_deliveries_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "manual_onboarding_reminder_deliveries_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      meeting_notification_update_signals: {
        Row: {
          counseling_case_id: string
          meeting_id: string
          revision: number
        }
        ComputedFields: never
        Insert: {
          counseling_case_id: string
          meeting_id: string
          revision?: number
        }
        Update: {
          counseling_case_id?: string
          meeting_id?: string
          revision?: number
        }
        Relationships: [
          {
            foreignKeyName: "meeting_notification_update_signals_counseling_case_id_fkey"
            columns: ["counseling_case_id"]
            isOneToOne: false
            referencedRelation: "counseling_cases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meeting_notification_update_signals_meeting_id_fkey"
            columns: ["meeting_id"]
            isOneToOne: true
            referencedRelation: "case_session_meetings"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_deliveries: {
        Row: {
          attempt_number: number
          bounced_at: string | null
          channel: string
          complained_at: string | null
          counseling_case_id: string | null
          created_at: string
          delayed_at: string | null
          delivered_at: string | null
          delivery_key: string | null
          error_category: string | null
          error_message: string | null
          event_type: string
          failed_at: string | null
          id: string
          last_provider_event_at: string | null
          meeting_id: string | null
          provider_message_id: string | null
          recipient_email: string | null
          recipient_profile_id: string | null
          related_entity_id: string
          related_entity_type: string
          resend_of_delivery_id: string | null
          sent_at: string | null
          status: string
          suppressed_at: string | null
          template_key: string
        }
        ComputedFields: never
        Insert: {
          attempt_number?: number
          bounced_at?: string | null
          channel: string
          complained_at?: string | null
          counseling_case_id?: string | null
          created_at?: string
          delayed_at?: string | null
          delivered_at?: string | null
          delivery_key?: string | null
          error_category?: string | null
          error_message?: string | null
          event_type: string
          failed_at?: string | null
          id?: string
          last_provider_event_at?: string | null
          meeting_id?: string | null
          provider_message_id?: string | null
          recipient_email?: string | null
          recipient_profile_id?: string | null
          related_entity_id: string
          related_entity_type: string
          resend_of_delivery_id?: string | null
          sent_at?: string | null
          status?: string
          suppressed_at?: string | null
          template_key: string
        }
        Update: {
          attempt_number?: number
          bounced_at?: string | null
          channel?: string
          complained_at?: string | null
          counseling_case_id?: string | null
          created_at?: string
          delayed_at?: string | null
          delivered_at?: string | null
          delivery_key?: string | null
          error_category?: string | null
          error_message?: string | null
          event_type?: string
          failed_at?: string | null
          id?: string
          last_provider_event_at?: string | null
          meeting_id?: string | null
          provider_message_id?: string | null
          recipient_email?: string | null
          recipient_profile_id?: string | null
          related_entity_id?: string
          related_entity_type?: string
          resend_of_delivery_id?: string | null
          sent_at?: string | null
          status?: string
          suppressed_at?: string | null
          template_key?: string
        }
        Relationships: [
          {
            foreignKeyName: "notification_deliveries_counseling_case_id_fkey"
            columns: ["counseling_case_id"]
            isOneToOne: false
            referencedRelation: "counseling_cases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notification_deliveries_meeting_id_fkey"
            columns: ["meeting_id"]
            isOneToOne: false
            referencedRelation: "case_session_meetings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notification_deliveries_recipient_profile_id_fkey"
            columns: ["recipient_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notification_deliveries_resend_of_delivery_id_fkey"
            columns: ["resend_of_delivery_id"]
            isOneToOne: false
            referencedRelation: "notification_deliveries"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_webhook_events: {
        Row: {
          delivery_id: string | null
          event_type: string
          provider_event_id: string
          received_at: string
        }
        ComputedFields: never
        Insert: {
          delivery_id?: string | null
          event_type: string
          provider_event_id: string
          received_at?: string
        }
        Update: {
          delivery_id?: string | null
          event_type?: string
          provider_event_id?: string
          received_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "notification_webhook_events_delivery_id_fkey"
            columns: ["delivery_id"]
            isOneToOne: false
            referencedRelation: "notification_deliveries"
            referencedColumns: ["id"]
          },
        ]
      }
      onboarding_reminder_deliveries: {
        Row: {
          attempt_count: number
          claim_token: string
          claimed_at: string
          created_at: string
          error_category: string | null
          error_message: string | null
          finished_at: string | null
          id: string
          intake_request_id: string
          invitation_id: string
          invited_status_history_id: number
          provider_message_id: string | null
          recipient_email: string
          recipient_profile_id: string | null
          sent_at: string | null
          state: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          attempt_count?: number
          claim_token?: string
          claimed_at?: string
          created_at?: string
          error_category?: string | null
          error_message?: string | null
          finished_at?: string | null
          id?: string
          intake_request_id: string
          invitation_id: string
          invited_status_history_id: number
          provider_message_id?: string | null
          recipient_email: string
          recipient_profile_id?: string | null
          sent_at?: string | null
          state?: string
          updated_at?: string
        }
        Update: {
          attempt_count?: number
          claim_token?: string
          claimed_at?: string
          created_at?: string
          error_category?: string | null
          error_message?: string | null
          finished_at?: string | null
          id?: string
          intake_request_id?: string
          invitation_id?: string
          invited_status_history_id?: number
          provider_message_id?: string | null
          recipient_email?: string
          recipient_profile_id?: string | null
          sent_at?: string | null
          state?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "onboarding_reminder_deliveries_intake_request_id_fkey"
            columns: ["intake_request_id"]
            isOneToOne: false
            referencedRelation: "intake_requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "onboarding_reminder_deliveries_invitation_id_fkey"
            columns: ["invitation_id"]
            isOneToOne: false
            referencedRelation: "invitations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "onboarding_reminder_deliveries_invited_status_history_id_fkey"
            columns: ["invited_status_history_id"]
            isOneToOne: false
            referencedRelation: "intake_request_status_history"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "onboarding_reminder_deliveries_recipient_profile_id_fkey"
            columns: ["recipient_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      profile_photo_handoffs: {
        Row: {
          completed_at: string | null
          created_at: string
          expires_at: string
          id: string
          profile_id: string
          token_hash: string
          upload_attempt_id: string | null
          upload_claimed_at: string | null
          upload_object_path: string | null
          upload_previous_photo_path: string | null
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          created_at?: string
          expires_at: string
          id?: string
          profile_id: string
          token_hash: string
          upload_attempt_id?: string | null
          upload_claimed_at?: string | null
          upload_object_path?: string | null
          upload_previous_photo_path?: string | null
        }
        Update: {
          completed_at?: string | null
          created_at?: string
          expires_at?: string
          id?: string
          profile_id?: string
          token_hash?: string
          upload_attempt_id?: string | null
          upload_claimed_at?: string | null
          upload_object_path?: string | null
          upload_previous_photo_path?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "profile_photo_handoffs_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      profile_roles: {
        Row: {
          assigned_at: string
          assigned_by: string | null
          profile_id: string
          role: Database["public"]["Enums"]["app_role"]
        }
        ComputedFields: never
        Insert: {
          assigned_at?: string
          assigned_by?: string | null
          profile_id: string
          role: Database["public"]["Enums"]["app_role"]
        }
        Update: {
          assigned_at?: string
          assigned_by?: string | null
          profile_id?: string
          role?: Database["public"]["Enums"]["app_role"]
        }
        Relationships: [
          {
            foreignKeyName: "profile_roles_assigned_by_fkey"
            columns: ["assigned_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "profile_roles_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          campus_id: string | null
          created_at: string
          deactivated_at: string | null
          email: string | null
          first_name: string
          gender: string | null
          id: string
          last_name: string
          onboarding_completed_at: string | null
          phone: string | null
          photo_path: string | null
          status: Database["public"]["Enums"]["profile_status"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          campus_id?: string | null
          created_at?: string
          deactivated_at?: string | null
          email?: string | null
          first_name?: string
          gender?: string | null
          id: string
          last_name?: string
          onboarding_completed_at?: string | null
          phone?: string | null
          photo_path?: string | null
          status?: Database["public"]["Enums"]["profile_status"]
          updated_at?: string
        }
        Update: {
          campus_id?: string | null
          created_at?: string
          deactivated_at?: string | null
          email?: string | null
          first_name?: string
          gender?: string | null
          id?: string
          last_name?: string
          onboarding_completed_at?: string | null
          phone?: string | null
          photo_path?: string | null
          status?: Database["public"]["Enums"]["profile_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "profiles_campus_id_fkey"
            columns: ["campus_id"]
            isOneToOne: false
            referencedRelation: "campuses"
            referencedColumns: ["id"]
          },
        ]
      }
      resource_storage_cleanup: {
        Row: {
          attempts: number
          created_at: string
          last_error: string | null
          not_before: string
          resource_id: string
          storage_path: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          created_at?: string
          last_error?: string | null
          not_before?: string
          resource_id: string
          storage_path: string
        }
        Update: {
          attempts?: number
          created_at?: string
          last_error?: string | null
          not_before?: string
          resource_id?: string
          storage_path?: string
        }
        Relationships: []
      }
      resource_uploads: {
        Row: {
          created_at: string
          expires_at: string
          id: string
          mime_type: string
          original_filename: string
          resource_id: string
          size_bytes: number
          storage_path: string
          uploaded_by: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          expires_at?: string
          id?: string
          mime_type: string
          original_filename: string
          resource_id: string
          size_bytes: number
          storage_path: string
          uploaded_by: string
        }
        Update: {
          created_at?: string
          expires_at?: string
          id?: string
          mime_type?: string
          original_filename?: string
          resource_id?: string
          size_bytes?: number
          storage_path?: string
          uploaded_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "resource_uploads_resource_id_fkey"
            columns: ["resource_id"]
            isOneToOne: false
            referencedRelation: "resources"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "resource_uploads_uploaded_by_fkey"
            columns: ["uploaded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      resource_versions: {
        Row: {
          created_at: string
          id: string
          mime_type: string
          original_filename: string
          resource_id: string
          size_bytes: number
          storage_path: string
          uploaded_by: string
          version_number: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id: string
          mime_type: string
          original_filename: string
          resource_id: string
          size_bytes: number
          storage_path: string
          uploaded_by: string
          version_number: number
        }
        Update: {
          created_at?: string
          id?: string
          mime_type?: string
          original_filename?: string
          resource_id?: string
          size_bytes?: number
          storage_path?: string
          uploaded_by?: string
          version_number?: number
        }
        Relationships: [
          {
            foreignKeyName: "resource_versions_resource_id_fkey"
            columns: ["resource_id"]
            isOneToOne: false
            referencedRelation: "resources"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "resource_versions_uploaded_by_fkey"
            columns: ["uploaded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      resources: {
        Row: {
          archived_at: string | null
          archived_by: string | null
          category: string
          created_at: string
          created_by: string
          current_version_id: string | null
          description: string | null
          id: string
          last_version_number: number
          title: string
          updated_at: string
          updated_by: string
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          archived_by?: string | null
          category: string
          created_at?: string
          created_by: string
          current_version_id?: string | null
          description?: string | null
          id?: string
          last_version_number?: number
          title: string
          updated_at?: string
          updated_by: string
        }
        Update: {
          archived_at?: string | null
          archived_by?: string | null
          category?: string
          created_at?: string
          created_by?: string
          current_version_id?: string | null
          description?: string | null
          id?: string
          last_version_number?: number
          title?: string
          updated_at?: string
          updated_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "resources_archived_by_fkey"
            columns: ["archived_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "resources_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "resources_current_version_fk"
            columns: ["id", "current_version_id"]
            isOneToOne: false
            referencedRelation: "resource_versions"
            referencedColumns: ["resource_id", "id"]
          },
          {
            foreignKeyName: "resources_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      session_counselor_material_pages: {
        Row: {
          id: string
          page_id: string
          position: number
          rich_text_content: NonNullable<Json>
          title: string
          version_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          page_id: string
          position: number
          rich_text_content: NonNullable<Json>
          title?: string
          version_id: string
        }
        Update: {
          id?: string
          page_id?: string
          position?: number
          rich_text_content?: NonNullable<Json>
          title?: string
          version_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "session_counselor_material_pages_version_id_fkey"
            columns: ["version_id"]
            isOneToOne: false
            referencedRelation: "session_counselor_material_versions"
            referencedColumns: ["id"]
          },
        ]
      }
      session_counselor_material_versions: {
        Row: {
          created_at: string
          created_by: string
          id: string
          published_at: string | null
          published_by: string | null
          session_id: string
          status: string
          version_number: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          id?: string
          published_at?: string | null
          published_by?: string | null
          session_id: string
          status?: string
          version_number: number
        }
        Update: {
          created_at?: string
          created_by?: string
          id?: string
          published_at?: string | null
          published_by?: string | null
          session_id?: string
          status?: string
          version_number?: number
        }
        Relationships: [
          {
            foreignKeyName: "session_counselor_material_versions_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "session_counselor_material_versions_published_by_fkey"
            columns: ["published_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "session_counselor_material_versions_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      session_material_blocks: {
        Row: {
          block_type: string
          created_at: string
          description: string | null
          id: string
          is_recommended: boolean
          position: number
          resource_category: string | null
          resource_id: string | null
          rich_text_content: Json | null
          session_id: string
          title: string | null
          updated_at: string
          url: string | null
        }
        ComputedFields: never
        Insert: {
          block_type: string
          created_at?: string
          description?: string | null
          id?: string
          is_recommended?: boolean
          position: number
          resource_category?: string | null
          resource_id?: string | null
          rich_text_content?: Json | null
          session_id: string
          title?: string | null
          updated_at?: string
          url?: string | null
        }
        Update: {
          block_type?: string
          created_at?: string
          description?: string | null
          id?: string
          is_recommended?: boolean
          position?: number
          resource_category?: string | null
          resource_id?: string | null
          rich_text_content?: Json | null
          session_id?: string
          title?: string | null
          updated_at?: string
          url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "session_material_blocks_resource_id_fkey"
            columns: ["resource_id"]
            isOneToOne: false
            referencedRelation: "resources"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "session_material_blocks_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      sessions: {
        Row: {
          created_at: string
          created_by: string
          id: string
          is_final: boolean
          published_at: string | null
          sequence_number: number
          status: Database["public"]["Enums"]["session_status"]
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          id?: string
          is_final?: boolean
          published_at?: string | null
          sequence_number?: never
          status?: Database["public"]["Enums"]["session_status"]
          title: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string
          id?: string
          is_final?: boolean
          published_at?: string | null
          sequence_number?: never
          status?: Database["public"]["Enums"]["session_status"]
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "sessions_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      supervision_assignments: {
        Row: {
          assigned_by: string
          coach_group_id: string
          counselor_group_id: string
          created_at: string
          ended_at: string | null
          id: string
          started_at: string
        }
        ComputedFields: never
        Insert: {
          assigned_by: string
          coach_group_id: string
          counselor_group_id: string
          created_at?: string
          ended_at?: string | null
          id?: string
          started_at?: string
        }
        Update: {
          assigned_by?: string
          coach_group_id?: string
          counselor_group_id?: string
          created_at?: string
          ended_at?: string | null
          id?: string
          started_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "supervision_assignments_assigned_by_fkey"
            columns: ["assigned_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "supervision_assignments_coach_group_id_fkey"
            columns: ["coach_group_id"]
            isOneToOne: false
            referencedRelation: "groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "supervision_assignments_counselor_group_id_fkey"
            columns: ["counselor_group_id"]
            isOneToOne: false
            referencedRelation: "groups"
            referencedColumns: ["id"]
          },
        ]
      }
      system_heartbeat: {
        Row: {
          last_seen_at: string
          name: string
        }
        ComputedFields: never
        Insert: {
          last_seen_at?: string
          name: string
        }
        Update: {
          last_seen_at?: string
          name?: string
        }
        Relationships: []
      }
      user_experience_preferences: {
        Row: {
          profile_id: string
          updated_at: string
          welcome_dismissed_at: string | null
        }
        ComputedFields: never
        Insert: {
          profile_id: string
          updated_at?: string
          welcome_dismissed_at?: string | null
        }
        Update: {
          profile_id?: string
          updated_at?: string
          welcome_dismissed_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "user_experience_preferences_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      accept_invitation: { Args: Record<PropertyKey, never>; Returns: Json }
      activate_first_case_session: {
        Args: {
          target_case_id: string
          target_ends_at: string
          target_selected_material_block_ids: string[]
          target_session_id: string
          target_starts_at: string
        }
        Returns: string
      }
      activate_invitation_account: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      admin_assert_incomplete_profile: {
        Args: { target_profile_id: string }
        Returns: undefined
      }
      admin_complete_onboarding: {
        Args: { target_profile_id: string }
        Returns: undefined
      }
      admin_get_onboarding_readiness: {
        Args: { target_profile_id: string }
        Returns: Json
      }
      admin_set_profile_photo: {
        Args: { target_profile_id: string }
        Returns: undefined
      }
      admin_update_incomplete_profile: {
        Args: {
          target_campus_id: string
          target_first_name: string
          target_last_name: string
          target_phone: string
          target_profile_id: string
        }
        Returns: undefined
      }
      assert_view_as_writes_allowed: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      assign_campus_lead_coach: {
        Args: {
          target_campus_lead_group_id: string
          target_coach_group_id: string
        }
        Returns: string
      }
      assign_campus_lead_counselor: {
        Args: {
          target_campus_lead_group_id: string
          target_counselor_group_id: string
        }
        Returns: string
      }
      assign_counseling_case: {
        Args: {
          reassignment_reason?: string
          target_assignment_type: Database["public"]["Enums"]["case_assignment_type"]
          target_case_id: string
          target_group_id: string
        }
        Returns: string
      }
      assign_counseling_case_as_campus_lead: {
        Args: {
          reassignment_reason?: string
          target_assignment_type: Database["public"]["Enums"]["case_assignment_type"]
          target_case_id: string
          target_group_id: string
        }
        Returns: string
      }
      assign_counseling_case_to_campus_lead: {
        Args: {
          reassignment_reason?: string
          target_case_id: string
          target_profile_id: string
        }
        Returns: string
      }
      assign_counselor_coach_supervision: {
        Args: {
          target_coach_group_id: string
          target_counselor_group_id: string
        }
        Returns: string
      }
      assign_homework: {
        Args: {
          target_case_id: string
          target_homework_id: string
          target_version_id: string
        }
        Returns: string
      }
      authorize_homework_completion_notification_delivery: {
        Args: { target_claim_token: string; target_notification_id: string }
        Returns: Json
      }
      authorize_homework_completion_recipient_delivery: {
        Args: {
          target_claim_token: string
          target_delivery_id: string
          target_notification_id: string
        }
        Returns: Json
      }
      authorize_manual_onboarding_reminder: {
        Args: {
          allowed_recipients: string[]
          target_claim_token: string
          target_delivery_id: string
        }
        Returns: boolean
      }
      authorize_onboarding_reminder_delivery: {
        Args: {
          allowed_recipients: string[]
          target_claim_token: string
          target_delivery_id: string
        }
        Returns: boolean
      }
      begin_pending_invitation_edit: {
        Args: {
          expected_email: string
          expected_first_name: string
          expected_gender: string
          expected_last_name: string
          expected_phone: string
          next_email: string
          next_first_name: string
          next_gender: string
          next_last_name: string
          next_phone: string
          target_invitation_id: string
        }
        Returns: Json
      }
      cancel_case_session_meeting: {
        Args: { target_meeting_id: string }
        Returns: string
      }
      cancel_pending_invitation_edit: {
        Args: { target_claim_id: string }
        Returns: undefined
      }
      cancel_resource_upload: {
        Args: { target_upload_id: string }
        Returns: undefined
      }
      claim_due_homework_completion_dev_recipient_deliveries: {
        Args: { claim_limit?: number; target_recipient_emails?: string[] }
        Returns: {
          claim_token: string
          delivery_id: string
          manual_recovery: boolean
          notification_id: string
        }[]
      }
      claim_due_homework_completion_notifications: {
        Args: { claim_limit?: number }
        Returns: {
          claim_token: string
          manual_recovery: boolean
          notification_id: string
        }[]
      }
      claim_due_homework_completion_recipient_deliveries: {
        Args: { claim_limit?: number }
        Returns: {
          claim_token: string
          delivery_id: string
          manual_recovery: boolean
          notification_id: string
        }[]
      }
      claim_due_onboarding_reminder_deliveries: {
        Args: { allowed_recipients: string[]; claim_limit?: number }
        Returns: {
          claim_token: string
          delivery_id: string
          intake_request_id: string
          invitation_id: string
          invited_status_history_id: number
          recipient_email: string
        }[]
      }
      claim_homework_completion_dev_test_notification: {
        Args: {
          target_case_session_id: string
          target_couple_group_id: string
          target_notification_id: string
          target_recipient_emails: string[]
        }
        Returns: {
          claim_token: string
          delivery_id: string
          manual_recovery: boolean
          notification_id: string
        }[]
      }
      claim_intake_notification_resend: {
        Args: {
          target_recipient_kind: string
          target_request_id: string
          target_staff_profile_id?: string
        }
        Returns: Json
      }
      claim_manual_onboarding_reminder: {
        Args: { allowed_recipients: string[]; target_delivery_id: string }
        Returns: {
          claim_token: string
          delivery_id: string
          recipient_email: string
        }[]
      }
      claim_manual_onboarding_reminders: {
        Args: { allowed_recipients: string[]; claim_limit?: number }
        Returns: {
          claim_token: string
          delivery_id: string
          recipient_email: string
        }[]
      }
      claim_profile_photo_handoff_upload: {
        Args: { target_attempt_id: string; target_token_hash: string }
        Returns: Json
      }
      cleanup_intake_permanent_delete_verifier_artifacts: {
        Args: { target_group_ids: string[] }
        Returns: Json
      }
      cleanup_people_lifecycle_verifier_artifacts: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      cleanup_verifier_relationship_artifacts: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      close_counseling_case_incomplete: {
        Args: {
          closure_notes?: string
          closure_reason?: string
          target_case_session_id: string
        }
        Returns: undefined
      }
      complete_case_session_schedule_next: {
        Args: {
          override_confirmation?: string
          target_case_session_id: string
          target_ends_at: string
          target_selected_material_block_ids: string[]
          target_session_id: string
          target_starts_at: string
        }
        Returns: string
      }
      complete_counseling_program: {
        Args: { override_confirmation?: string; target_case_session_id: string }
        Returns: undefined
      }
      complete_onboarding: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      complete_profile_photo_handoff: {
        Args: { target_token_hash: string }
        Returns: undefined
      }
      configure_case_assessment_schedule: {
        Args: {
          target_assessment_id: string
          target_case_id: string
          target_session_id?: string
          target_version_id: string
        }
        Returns: string
      }
      correct_intake_request_review_status: {
        Args: {
          target_request_id: string
          target_status: Database["public"]["Enums"]["intake_request_status"]
        }
        Returns: undefined
      }
      count_unread_in_app_notifications: {
        Args: { target_profile_id?: string }
        Returns: number
      }
      create_intake_note: {
        Args: {
          target_body: string
          target_request_id: string
          target_submission_id: string
        }
        Returns: Json
      }
      create_intake_request: { Args: { payload: Json }; Returns: string }
      create_intake_request_with_city_optional: {
        Args: { payload: Json }
        Returns: string
      }
      create_intake_request_with_required_city: {
        Args: { payload: Json }
        Returns: string
      }
      create_intake_request_without_gender: {
        Args: { payload: Json }
        Returns: string
      }
      create_invitations: { Args: { payload: Json }; Returns: Json }
      create_profile_photo_handoff: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      delete_disposable_intake_graph: {
        Args: { target_intake_id: string }
        Returns: Json
      }
      delete_disposable_team_graph: {
        Args: { target_group_id: string }
        Returns: Json
      }
      delete_intake_note: { Args: { target_note_id: string }; Returns: Json }
      delete_intake_request: {
        Args: { target_request_id: string }
        Returns: Json
      }
      delete_resource: {
        Args: { target_resource_id: string }
        Returns: undefined
      }
      delete_session_material_block: {
        Args: { target_block_id: string }
        Returns: undefined
      }
      dismiss_first_login_welcome: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      duplicate_session_material_block: {
        Args: { target_block_id: string }
        Returns: string
      }
      ensure_and_assign_counseling_case: {
        Args: {
          reassignment_reason?: string
          target_assignment_type: Database["public"]["Enums"]["case_assignment_type"]
          target_couple_group_id: string
          target_group_id: string
          target_profile_id: string
        }
        Returns: string
      }
      enter_onboarding: { Args: Record<PropertyKey, never>; Returns: undefined }
      expire_resource_uploads: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      fail_homework_completion_notification_before_delivery: {
        Args: {
          failure_code: string
          target_claim_token: string
          target_notification_id: string
        }
        Returns: boolean
      }
      fail_homework_completion_recipient_before_delivery: {
        Args: {
          failure_code: string
          target_claim_token: string
          target_delivery_id: string
          target_notification_id: string
        }
        Returns: boolean
      }
      finalize_profile_photo_handoff_upload: {
        Args: { target_attempt_id: string; target_token_hash: string }
        Returns: boolean
      }
      finalize_resource_upload: {
        Args: { target_upload_id: string }
        Returns: {
          created_at: string
          id: string
          mime_type: string
          original_filename: string
          resource_id: string
          size_bytes: number
          storage_path: string
          uploaded_by: string
          version_number: number
        }
        SetofOptions: {
          from: "*"
          to: "resource_versions"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      finish_homework_completion_notification_attempt: {
        Args: {
          error_category?: string
          outcome: string
          target_claim_token: string
          target_notification_id: string
          target_provider_message_id?: string
        }
        Returns: string
      }
      finish_homework_completion_recipient_attempt: {
        Args: {
          provider_outcome: string
          target_claim_token: string
          target_delivery_id: string
          target_error_category?: string
          target_notification_id: string
          target_provider_message_id?: string
        }
        Returns: string
      }
      finish_manual_onboarding_reminder: {
        Args: {
          next_error_category?: string
          next_provider_message_id?: string
          next_state: string
          target_claim_token: string
          target_delivery_id: string
        }
        Returns: boolean
      }
      finish_onboarding_reminder_delivery: {
        Args: {
          next_error_category?: string
          next_error_message?: string
          next_provider_message_id?: string
          next_state: string
          target_claim_token: string
          target_delivery_id: string
        }
        Returns: boolean
      }
      finish_pending_invitation_edit: {
        Args: { target_claim_id: string }
        Returns: Json
      }
      force_update_homework_assignment: {
        Args: {
          reason?: string
          target_assignment_id: string
          target_version_id: string
        }
        Returns: undefined
      }
      get_authorized_couple_campuses: {
        Args: { target_group_ids: string[] }
        Returns: {
          campus_id: string
          campus_name: string
          couple_group_id: string
        }[]
      }
      get_campus_lead_assignment_candidates: {
        Args: { target_campus_id: string }
        Returns: {
          assignment_eligible: boolean
          campus_id: string
          campus_name: string
          case_status: string
          couple_group_id: string
          group_name: string
          partners: Json
        }[]
      }
      get_campus_lead_couple_detail: {
        Args: { target_couple_group_id: string }
        Returns: {
          assessment_completion: Json
          campus_id: string
          campus_name: string
          case_status: string
          counseling_case_id: string
          counselor: Json
          couple_group_id: string
          couple_name: string
          current_session_id: string
          group_updated_at: string
          homework_completion: Json
          partners: Json
          session_progress: string
        }[]
      }
      get_campus_lead_couple_pending_invitations: {
        Args: { target_group_id: string }
        Returns: {
          campus_id: string
          delivery_error_category: string
          email: string
          first_name: string
          invitation_id: string
          last_delivery_succeeded_at: string
          last_name: string
          resend_eligible: boolean
        }[]
      }
      get_campus_lead_couple_pending_invitations_v2: {
        Args: { target_group_id: string }
        Returns: {
          campus_id: string
          delivery_error_category: string
          email: string
          first_name: string
          gender: string
          invitation_id: string
          last_delivery_succeeded_at: string
          last_name: string
          member_position: number
          phone: string
          resend_eligible: boolean
        }[]
      }
      get_campus_lead_dashboard_metrics: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      get_campus_lead_intake_couple_invitation_statuses: {
        Args: { target_request_id: string }
        Returns: {
          email: string
          invitation_id: string
          status: string
        }[]
      }
      get_campus_lead_invitation_for_resend: {
        Args: { target_invitation_id: string }
        Returns: {
          auth_user_id: string
          campus_id: string
          email: string
          first_name: string
          group_id: string
          id: string
          intended_role: string
          last_name: string
          status: string
        }[]
      }
      get_campus_lead_oversight_projection: {
        Args: { target_campus_id: string }
        Returns: {
          assessment_completion: Json
          assigned_teams: Json
          case_status: string
          counseling_case_id: string
          couple_group_id: string
          couple_name: string
          homework_completion: Json
          meeting_starts_at: string
          meeting_status: string
          ministry_stage: string
          other_outcome: string
          session_progress: string
        }[]
      }
      get_campus_lead_oversight_projection_v2: {
        Args: { target_campus_id: string }
        Returns: {
          assessment_completion: Json
          assigned_teams: Json
          case_status: string
          counseling_case_id: string
          couple_group_id: string
          couple_name: string
          current_session_id: string
          current_session_is_published: boolean
          homework_completion: Json
          meeting_starts_at: string
          meeting_status: string
          ministry_stage: string
          other_outcome: string
          session_progress: string
        }[]
      }
      get_campus_lead_pending_group_invitations: {
        Args: { target_group_id: string }
        Returns: {
          delivery_error_category: string
          email: string
          first_name: string
          invitation_id: string
          last_delivery_succeeded_at: string
          last_name: string
          status: string
        }[]
      }
      get_campus_lead_team_directory: {
        Args: { target_campus_id: string }
        Returns: {
          active_member_count: number
          active_members: Json
          campus_id: string
          pending_invitations: Json
          team_id: string
          team_name: string
          team_type: string
        }[]
      }
      get_campus_lead_team_updated_at: {
        Args: { target_campus_id: string }
        Returns: {
          team_id: string
          updated_at: string
        }[]
      }
      get_case_assessment_catalog: {
        Args: { target_case_id: string }
        Returns: {
          assessment_id: string
          description: string
          published_version_id: string
          published_version_number: number
          system_default_session_id: string
          title: string
        }[]
      }
      get_case_session_counselor_material_snapshot: {
        Args: { target_case_session_id: string }
        Returns: Json
      }
      get_counseling_contact_group: {
        Args: { target_case_id: string; target_group_id: string }
        Returns: {
          assignment_type: string
          campus_name: string
          case_status: string
          email: string
          first_name: string
          gender: string
          group_id: string
          group_name: string
          group_type: string
          last_name: string
          member_id: string
          member_position: number
          onboarding_completed_at: string
          phone: string
          photo_path: string
          profile_status: string
          roles: string[]
        }[]
      }
      get_counseling_oversight_couple_identity: {
        Args: { target_case_id: string; target_team_id: string }
        Returns: {
          counseling_case_id: string
          couple_group_id: string
          first_name: string
          gender: string
          group_name: string
          last_name: string
          photo_path: string
          profile_id: string
        }[]
      }
      get_counseling_oversight_progress: {
        Args: { target_team_id: string }
        Returns: {
          case_status: string
          counseling_case_id: string
          couple_group_id: string
          couple_name: string
          homework_status: string
          next_meeting_at: string
          session_progress: string
          team_id: string
          team_name: string
        }[]
      }
      get_counseling_workspace_couple_identity: {
        Args: { target_case_id: string }
        Returns: {
          counseling_case_id: string
          couple_group_id: string
          first_name: string
          gender: string
          group_name: string
          last_name: string
          photo_path: string
          profile_id: string
        }[]
      }
      get_counselor_material_draft: {
        Args: { target_session_id: string }
        Returns: Json
      }
      get_counselor_submitted_homework_review: {
        Args: { target_progress_id: string }
        Returns: Json
      }
      get_current_couple_case_counselor: {
        Args: Record<PropertyKey, never>
        Returns: {
          counseling_case_id: string
          counselor_group_id: string
          counselor_name: string
        }[]
      }
      get_current_couple_case_team: {
        Args: Record<PropertyKey, never>
        Returns: {
          campus_lead_name: string
          coach_name: string
          counseling_case_id: string
          counselor_name: string
          published_session_count: number
        }[]
      }
      get_current_view_as_context: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      get_current_workspace_team_relationship_profile: {
        Args: { target_team_id: string; target_workspace: string }
        Returns: {
          campus_id: string
          campus_name: string
          group_type: Database["public"]["Enums"]["group_type"]
          invitations: Json
          members: Json
          relationship_type: string
          team_id: string
          team_name: string
          updated_at: string
        }[]
      }
      get_current_workspace_team_relationships: {
        Args: { target_workspace: string }
        Returns: {
          campus_name: string
          group_members: Json
          group_type: Database["public"]["Enums"]["group_type"]
          invitations: Json
          relationship_type: string
          team_id: string
          team_name: string
        }[]
      }
      get_dashboard_counseling_progression: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      get_dashboard_intake_referral_count: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      get_dashboard_team_availability: {
        Args: Record<PropertyKey, never>
        Returns: {
          accepting_new_couples: boolean
          campus_name: string
          couple_count: number
          team_id: string
          team_name: string
          team_type: string
        }[]
      }
      get_homework_completion_notification_attempt_id: {
        Args: { target_claim_token: string; target_notification_id: string }
        Returns: string
      }
      get_homework_completion_recipient_delivery_context: {
        Args: {
          target_claim_token: string
          target_delivery_id: string
          target_notification_id: string
        }
        Returns: Json
      }
      get_homework_reopen_eligibility: {
        Args: { target_case_id: string }
        Returns: boolean
      }
      get_intake_notes: {
        Args: {
          target_before_created_at?: string
          target_before_note_id?: string
          target_page_size?: number
          target_request_id: string
        }
        Returns: Json
      }
      get_intake_request_alerts: {
        Args: { target_campus_id?: string }
        Returns: {
          alert_type: string
          campus_id: string
          campus_name: string
          elapsed_hours: number
          incomplete_partners: Json
          request_id: string
          request_status: string
          status_entered_at: string
          submitted_at: string
          threshold_hours: number
        }[]
      }
      get_manual_onboarding_reminder_status: {
        Args: { target_profile_id: string }
        Returns: Json
      }
      get_my_counseling_team_availability: {
        Args: { target_group_type: string }
        Returns: {
          accepting_new_couples: boolean
          team_id: string
        }[]
      }
      get_or_create_homework_draft: {
        Args: { source_version_id?: string; target_homework_id: string }
        Returns: string
      }
      get_or_create_homework_draft_for_session: {
        Args: { target_session_id: string }
        Returns: string
      }
      get_oversight_counselor_teams: {
        Args: { target_coach_team_id: string }
        Returns: {
          campus_name: string
          id: string
          name: string
        }[]
      }
      get_partner_assessment_score_history: {
        Args: { target_schedule_id: string }
        Returns: {
          category_key: string
          category_label: string
          is_primary: boolean
          partner_name: string
          rank: number
          score: number
          submitted_at: string
        }[]
      }
      get_published_session_material_options: {
        Args: Record<PropertyKey, never>
        Returns: {
          block_id: string
          block_position: number
          block_type: string
          is_recommended: boolean
          label: string
          resource_category: string
          session_id: string
        }[]
      }
      get_view_as_couple_session_material: {
        Args: { target_case_session_id: string }
        Returns: Json
      }
      get_view_as_couple_session_material_sessions: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      get_view_as_couple_workspace_summary: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      invite_intake_request: {
        Args: { target_request_id: string }
        Returns: Json
      }
      list_homework_completion_recipient_delivery_alerts: {
        Args: { target_limit?: number }
        Returns: {
          case_session_id: string
          completion_cycle: number
          counseling_case_id: string
          created_at: string
          delivery_id: string
          notification_id: string
          recipient_name: string
          recipient_profile_id: string
          session_number: number
          session_title: string
          status: string
          status_code: string
        }[]
      }
      list_in_app_notification_page: {
        Args: {
          target_before_created_at?: string
          target_before_id?: string
          target_limit?: number
          target_profile_id?: string
        }
        Returns: {
          campus_name: string
          case_session_id: string
          created_at: string
          destination_href: string
          id: string
          intake_request_id: string
          message: string
          notification_type: string
          partner_name: string
          read_at: string
          requester_name: string
          submitted_at: string
          title: string
        }[]
      }
      mark_all_in_app_notifications_read: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      mark_in_app_notification_read: {
        Args: { target_notification_id: string }
        Returns: boolean
      }
      move_session_builder_content_between_sessions: {
        Args: {
          destination_homework_updated_at: string
          destination_homework_version_id: string
          destination_page_id: string
          destination_session_id: string
          destination_session_updated_at: string
          move_kind: string
          source_homework_updated_at: string
          source_homework_version_id: string
          source_item_id: string
          source_session_id: string
          source_session_updated_at: string
        }
        Returns: Json
      }
      persist_participant_homework: {
        Args: {
          target_answers: Json
          target_intent: string
          target_progress_id: string
        }
        Returns: Database["public"]["Enums"]["homework_progress_status"]
      }
      prepare_homework_completion_notification_payload: {
        Args: {
          target_claim_token: string
          target_notification_id: string
          target_provider_payload: Json
        }
        Returns: Json
      }
      prepare_homework_completion_recipient_payload: {
        Args: {
          target_claim_token: string
          target_delivery_id: string
          target_notification_id: string
          target_provider_payload: Json
        }
        Returns: Json
      }
      prepare_resource_upload: {
        Args: {
          target_category: string
          target_description: string
          target_mime_type: string
          target_original_filename: string
          target_resource_id: string
          target_safe_filename: string
          target_size_bytes: number
          target_title: string
        }
        Returns: {
          created_at: string
          expires_at: string
          id: string
          mime_type: string
          original_filename: string
          resource_id: string
          size_bytes: number
          storage_path: string
          uploaded_by: string
        }
        SetofOptions: {
          from: "*"
          to: "resource_uploads"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      prune_resource_versions: {
        Args: { keep_previous: number; target_resource_id: string }
        Returns: number
      }
      publish_assessment_version: {
        Args: { target_version_id: string }
        Returns: undefined
      }
      publish_homework_version: {
        Args: { target_version_id: string }
        Returns: undefined
      }
      reconcile_homework_completion_notification_attempt: {
        Args: {
          provider_outcome: string
          target_attempt_id: string
          target_error_category?: string
          target_provider_event_id?: string
          target_provider_message_id?: string
        }
        Returns: string
      }
      reconcile_homework_completion_notification_attempt_cycle_legacy: {
        Args: {
          provider_outcome: string
          target_attempt_id: string
          target_error_category?: string
          target_provider_event_id?: string
          target_provider_message_id?: string
        }
        Returns: string
      }
      reconcile_homework_completion_recipient_attempt: {
        Args: {
          provider_outcome: string
          target_attempt_id: string
          target_error_category?: string
          target_provider_event_id?: string
          target_provider_message_id?: string
        }
        Returns: string
      }
      record_campus_lead_invitation_auth_identity: {
        Args: { target_auth_user_id: string; target_invitation_id: string }
        Returns: undefined
      }
      record_campus_lead_invitation_delivery: {
        Args: {
          failure_category: string
          succeeded: boolean
          target_auth_user_id: string
          target_invitation_id: string
        }
        Returns: undefined
      }
      record_campus_lead_invitation_resend: {
        Args: { target_invitation_id: string }
        Returns: undefined
      }
      record_intake_notification_webhook: {
        Args: {
          target_delivery_id: string
          target_event_type: string
          target_failure_message: string
          target_occurred_at: string
          target_provider_event_id: string
          target_provider_message_id: string
          target_provider_recipient: string
        }
        Returns: boolean
      }
      record_invitation_auth_identity: {
        Args: { target_auth_user_id: string; target_invitation_id: string }
        Returns: undefined
      }
      record_invitation_auth_reset: {
        Args: { target_invitation_id: string }
        Returns: undefined
      }
      record_invitation_delivery: {
        Args: {
          failure_category?: string
          succeeded: boolean
          target_auth_user_id: string
          target_invitation_id: string
        }
        Returns: undefined
      }
      record_invitation_resend: {
        Args: { target_invitation_id: string }
        Returns: undefined
      }
      record_invitation_setup_resend: {
        Args: { target_invitation_id: string }
        Returns: undefined
      }
      record_meeting_notification_webhook: {
        Args: {
          target_delivery_id?: string
          target_event_type: string
          target_failure_message?: string
          target_occurred_at: string
          target_provider_event_id: string
          target_provider_message_id: string
        }
        Returns: boolean
      }
      record_onboarding_photo: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      release_profile_photo_handoff_upload: {
        Args: { target_attempt_id: string; target_token_hash: string }
        Returns: Json
      }
      reopen_participant_homework: {
        Args: { target_case_id: string; target_progress_id: string }
        Returns: string
      }
      reorder_session_material_blocks: {
        Args: { target_block_ids: string[]; target_session_id: string }
        Returns: undefined
      }
      reorder_staff_team_members: {
        Args: {
          expected_member_keys: string[]
          ordered_member_keys: string[]
          target_group_id: string
        }
        Returns: boolean
      }
      request_homework_completion_notification_recovery: {
        Args: { target_notification_id: string }
        Returns: boolean
      }
      request_homework_completion_recipient_recovery: {
        Args: { target_delivery_id: string }
        Returns: boolean
      }
      request_manual_onboarding_reminder: {
        Args: { target_profile_id: string }
        Returns: string
      }
      request_view_as_session: {
        Args: { target_subject_id: string; target_workspace: string }
        Returns: Json
      }
      reschedule_case_assessment_schedule: {
        Args: {
          target_assessment_id: string
          target_case_id: string
          target_session_id: string
        }
        Returns: string
      }
      reschedule_case_session_meeting: {
        Args: {
          target_ends_at: string
          target_meeting_id: string
          target_starts_at: string
        }
        Returns: string
      }
      reset_counseling_journey: {
        Args: { reset_confirmation: string; target_case_id: string }
        Returns: undefined
      }
      reset_counseling_journey_impl: {
        Args: { reset_confirmation: string; target_case_id: string }
        Returns: undefined
      }
      retire_counselor_team: {
        Args: { target_group_id: string }
        Returns: boolean
      }
      save_assessment_response: {
        Args: {
          target_attempt_id: string
          target_choice_id: string
          target_question_id: string
        }
        Returns: undefined
      }
      save_counselor_material_draft: {
        Args: {
          publish_draft?: boolean
          target_expected_draft_id: string
          target_pages: Json
          target_session_id: string
        }
        Returns: Json
      }
      save_homework_answer: {
        Args: {
          target_answer: string
          target_block_id: string
          target_progress_id: string
        }
        Returns: undefined
      }
      save_onboarding_profile: {
        Args: {
          target_first_name: string
          target_last_name: string
          target_phone: string
        }
        Returns: Json
      }
      save_session_builder_state: {
        Args: {
          target_intent: string
          target_material: Json
          target_session_id: string
          target_title: string
        }
        Returns: Json
      }
      save_session_homework_authoring_state:
        | {
            Args: {
              publish_homework: boolean
              save_homework: boolean
              save_session: boolean
              target_homework_blocks: Json
              target_homework_version_id: string
              target_material: Json
              target_session_id: string
              target_session_intent: string
              target_title: string
            }
            Returns: Json
          }
        | {
            Args: {
              publish_homework: boolean
              save_homework: boolean
              save_session: boolean
              target_homework_blocks: Json
              target_homework_version_id: string
              target_is_final: boolean
              target_material: Json
              target_session_id: string
              target_session_intent: string
              target_title: string
            }
            Returns: Json
          }
      save_session_homework_authoring_state_with_pages: {
        Args: {
          publish_homework: boolean
          save_homework: boolean
          save_session: boolean
          target_deleted_page_ids: string[]
          target_homework_blocks: Json
          target_homework_version_id: string
          target_is_final: boolean
          target_material: Json
          target_page_delete_confirmation: string
          target_page_manifest: Json
          target_session_id: string
          target_session_intent: string
          target_title: string
        }
        Returns: Json
      }
      schedule_case_session_meeting: {
        Args: {
          target_case_id: string
          target_ends_at: string
          target_location: string
          target_session_id: string
          target_starts_at: string
        }
        Returns: string
      }
      schedule_followup_case_session_meeting: {
        Args: {
          target_case_session_id: string
          target_ends_at: string
          target_starts_at: string
        }
        Returns: string
      }
      schedule_initial_case_meeting: {
        Args: {
          target_case_id: string
          target_ends_at: string
          target_starts_at: string
        }
        Returns: string
      }
      set_assessment_counselor_preference: {
        Args: { target_assessment_id: string; target_session_id: string }
        Returns: undefined
      }
      set_my_counseling_team_availability: {
        Args: { target_accepting_new_couples: boolean; target_team_id: string }
        Returns: boolean
      }
      set_resource_archived: {
        Args: { should_archive: boolean; target_resource_id: string }
        Returns: {
          archived_at: string | null
          archived_by: string | null
          category: string
          created_at: string
          created_by: string
          current_version_id: string | null
          description: string | null
          id: string
          last_version_number: number
          title: string
          updated_at: string
          updated_by: string
        }
        SetofOptions: {
          from: "*"
          to: "resources"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      start_assessment_attempt: {
        Args: {
          target_participant_assignment_id: string
          voluntary_retake?: boolean
        }
        Returns: string
      }
      submit_assessment_attempt: {
        Args: { target_attempt_id: string }
        Returns: {
          category_key: string
          category_label: string
          is_primary: boolean
          rank: number
          score: number
        }[]
      }
      submit_homework: {
        Args: { target_progress_id: string }
        Returns: undefined
      }
      take_intake_request_action: {
        Args: {
          target_action: string
          target_reason_code?: string
          target_reason_detail?: string
          target_request_id: string
        }
        Returns: undefined
      }
      unassign_campus_lead_coach: {
        Args: {
          target_campus_lead_group_id: string
          target_coach_group_id: string
        }
        Returns: boolean
      }
      unassign_campus_lead_counselor: {
        Args: {
          target_campus_lead_group_id: string
          target_counselor_group_id: string
        }
        Returns: boolean
      }
      unassign_coach_case_assignment: {
        Args: {
          target_case_id: string
          target_group_id: string
          unassignment_reason?: string
        }
        Returns: boolean
      }
      unassign_counseling_case: {
        Args: { target_couple_group_id: string; unassignment_reason?: string }
        Returns: boolean
      }
      unassign_counselor_coach_supervision: {
        Args: { target_counselor_group_id: string }
        Returns: boolean
      }
      unassign_homework: {
        Args: { target_assignment_id: string }
        Returns: undefined
      }
      update_couple_partner_details: {
        Args: {
          target_couple_group_id: string
          target_first_name: string
          target_gender: string
          target_last_name: string
          target_phone: string
          target_profile_id: string
        }
        Returns: boolean
      }
      update_couple_partner_gender: {
        Args: {
          target_couple_group_id: string
          target_gender: string
          target_profile_id: string
        }
        Returns: boolean
      }
      update_global_intake_alert_settings: {
        Args: {
          next_invited_onboarding_hours: number
          next_ready_for_review_hours: number
          next_ready_to_invite_hours: number
          next_under_review_hours: number
        }
        Returns: {
          invited_onboarding_hours: number
          ready_for_review_hours: number
          ready_to_invite_hours: number
          under_review_hours: number
          updated_at: string
        }[]
      }
      update_global_reminder_settings: {
        Args: {
          next_homework_enabled: boolean
          next_homework_hours_before: number
          next_meeting_enabled: boolean
          next_meeting_hours_before: number
        }
        Returns: {
          homework_enabled: boolean
          homework_hours_before: number
          id: string
          intake_invited_onboarding_hours: number
          intake_ready_for_review_hours: number
          intake_ready_to_invite_hours: number
          intake_under_review_hours: number
          meeting_enabled: boolean
          meeting_hours_before: number
          updated_at: string
          updated_by: string | null
        }
        SetofOptions: {
          from: "*"
          to: "global_reminder_settings"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      update_intake_note: {
        Args: {
          target_body: string
          target_expected_updated_at: string
          target_note_id: string
        }
        Returns: Json
      }
      update_intake_request_status: {
        Args: {
          next_status: Database["public"]["Enums"]["intake_request_status"]
          target_request_id: string
        }
        Returns: undefined
      }
      update_managed_member_details: {
        Args: {
          expected_email: string
          expected_first_name: string
          expected_gender: string
          expected_last_name: string
          expected_phone: string
          next_first_name: string
          next_gender: string
          next_last_name: string
          next_phone: string
          target_group_id: string
          target_profile_id: string
        }
        Returns: boolean
      }
      update_own_profile: {
        Args: {
          target_first_name: string
          target_last_name: string
          target_phone: string
          target_photo_path?: string
        }
        Returns: undefined
      }
      update_resource_metadata: {
        Args: {
          target_description: string
          target_resource_id: string
          target_title: string
        }
        Returns: {
          archived_at: string | null
          archived_by: string | null
          category: string
          created_at: string
          created_by: string
          current_version_id: string | null
          description: string | null
          id: string
          last_version_number: number
          title: string
          updated_at: string
          updated_by: string
        }
        SetofOptions: {
          from: "*"
          to: "resources"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      verify_homework_completion_notification_webhook:
        | {
            Args: {
              target_attempt_id: string
              target_delivery_id: string
              target_notification_id: string
              target_provider_message_id: string
              target_provider_recipients: string[]
            }
            Returns: string
          }
        | {
            Args: {
              target_attempt_id: string
              target_notification_id: string
              target_provider_message_id: string
              target_provider_recipients: string[]
            }
            Returns: string
          }
      withdraw_homework: {
        Args: { target_homework_id: string }
        Returns: undefined
      }
    }
    Enums: {
      app_role:
        | "super_admin"
        | "admin"
        | "coach"
        | "counselor"
        | "couple"
        | "author"
        | "campus_lead"
      assessment_attempt_status: "in_progress" | "submitted"
      assessment_schedule_source:
        | "system_default"
        | "counselor_preference"
        | "case_override"
        | "manual"
      assessment_version_status: "draft" | "published" | "retired"
      case_assignment_type: "coach" | "counselor" | "campus_lead"
      case_session_status: "active" | "completed"
      case_status:
        | "requested"
        | "assessment"
        | "interviewed"
        | "matched"
        | "active"
        | "pending_final"
        | "finished"
        | "referred"
        | "inactive"
      group_type:
        | "couple"
        | "coach_team"
        | "counselor_team"
        | "campus_lead_team"
      homework_progress_status:
        | "not_started"
        | "in_progress"
        | "submitted"
        | "reviewed"
      homework_version_status: "draft" | "published"
      intake_relationship_status: "pre_engaged" | "engaged" | "married"
      intake_request_person_position: "requester" | "partner"
      intake_request_status:
        | "ready_for_review"
        | "under_review"
        | "ready_to_invite"
        | "invited"
        | "closed"
        | "referred_elsewhere"
      invitation_status: "pending" | "accepted" | "expired" | "revoked"
      profile_status:
        | "invited"
        | "active"
        | "deactivated"
        | "password_required"
        | "onboarding"
      session_status: "draft" | "published" | "archived"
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
      app_role: [
        "super_admin",
        "admin",
        "coach",
        "counselor",
        "couple",
        "author",
        "campus_lead",
      ],
      assessment_attempt_status: ["in_progress", "submitted"],
      assessment_schedule_source: [
        "system_default",
        "counselor_preference",
        "case_override",
        "manual",
      ],
      assessment_version_status: ["draft", "published", "retired"],
      case_assignment_type: ["coach", "counselor", "campus_lead"],
      case_session_status: ["active", "completed"],
      case_status: [
        "requested",
        "assessment",
        "interviewed",
        "matched",
        "active",
        "pending_final",
        "finished",
        "referred",
        "inactive",
      ],
      group_type: [
        "couple",
        "coach_team",
        "counselor_team",
        "campus_lead_team",
      ],
      homework_progress_status: [
        "not_started",
        "in_progress",
        "submitted",
        "reviewed",
      ],
      homework_version_status: ["draft", "published"],
      intake_relationship_status: ["pre_engaged", "engaged", "married"],
      intake_request_person_position: ["requester", "partner"],
      intake_request_status: [
        "ready_for_review",
        "under_review",
        "ready_to_invite",
        "invited",
        "closed",
        "referred_elsewhere",
      ],
      invitation_status: ["pending", "accepted", "expired", "revoked"],
      profile_status: [
        "invited",
        "active",
        "deactivated",
        "password_required",
        "onboarding",
      ],
      session_status: ["draft", "published", "archived"],
    },
  },
} as const
