
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: '17.2'
  }
  "public": {
          Tables: {
            "absence_suggestions": {
                  Row: {
                    "attended_before": number,"category": Database["public"]['Enums']["absence_category"],"created_at": string,"id": string,"is_current": boolean,"list_id": string,"member_id": string,"missed_in_a_row": number,"rank": number | null,"sundays_before": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attended_before": number,"category": Database["public"]['Enums']["absence_category"],"created_at"?: string,"id"?: string,"is_current"?: boolean,"list_id": string,"member_id": string,"missed_in_a_row": number,"rank"?: number | null,"sundays_before": number,"updated_at"?: string
                  }
                  Update: {
                    "attended_before"?: number,"category"?: Database["public"]['Enums']["absence_category"],"created_at"?: string,"id"?: string,"is_current"?: boolean,"list_id"?: string,"member_id"?: string,"missed_in_a_row"?: number,"rank"?: number | null,"sundays_before"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "absence_suggestions_list_id_fkey"
      columns: ["list_id"]
isOneToOne: false
      referencedRelation: "attendance_lists"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "absence_suggestions_member_id_fkey"
      columns: ["member_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    }
                  ]
                },"activities": {
                  Row: {
                    "active": boolean,"branch_id": string,"created_at": string,"id": string,"name": string,"sort_order": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"branch_id": string,"created_at"?: string,"id"?: string,"name": string,"sort_order"?: number,"updated_at"?: string
                  }
                  Update: {
                    "active"?: boolean,"branch_id"?: string,"created_at"?: string,"id"?: string,"name"?: string,"sort_order"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "activities_branch_id_fkey"
      columns: ["branch_id"]
isOneToOne: false
      referencedRelation: "branches"
      referencedColumns: ["id"]
    }
                  ]
                },"attendance_lists": {
                  Row: {
                    "approved_at": string | null,"approved_by": string | null,"assigned_at": string | null,"confirmed_at": string | null,"created_at": string,"id": string,"last_editor_change_at": string | null,"last_submission_id": string | null,"received_at": string | null,"revision": number,"service_group": Database["public"]['Enums']["service_group"],"service_id": string,"status": Database["public"]['Enums']["attendance_list_status"],"submitted_at": string | null,"submitted_by": string | null,"taker_id": string | null,"updated_at": string,"uploaded_late": boolean
                  }
                  ComputedFields: never
                  Insert: {
                    "approved_at"?: string | null,"approved_by"?: string | null,"assigned_at"?: string | null,"confirmed_at"?: string | null,"created_at"?: string,"id"?: string,"last_editor_change_at"?: string | null,"last_submission_id"?: string | null,"received_at"?: string | null,"revision"?: number,"service_group": Database["public"]['Enums']["service_group"],"service_id": string,"status"?: Database["public"]['Enums']["attendance_list_status"],"submitted_at"?: string | null,"submitted_by"?: string | null,"taker_id"?: string | null,"updated_at"?: string,"uploaded_late"?: boolean
                  }
                  Update: {
                    "approved_at"?: string | null,"approved_by"?: string | null,"assigned_at"?: string | null,"confirmed_at"?: string | null,"created_at"?: string,"id"?: string,"last_editor_change_at"?: string | null,"last_submission_id"?: string | null,"received_at"?: string | null,"revision"?: number,"service_group"?: Database["public"]['Enums']["service_group"],"service_id"?: string,"status"?: Database["public"]['Enums']["attendance_list_status"],"submitted_at"?: string | null,"submitted_by"?: string | null,"taker_id"?: string | null,"updated_at"?: string,"uploaded_late"?: boolean
                  }
                  Relationships: [
                    {
      foreignKeyName: "attendance_lists_approved_by_fkey"
      columns: ["approved_by"]
isOneToOne: false
      referencedRelation: "logins"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "attendance_lists_service_id_fkey"
      columns: ["service_id"]
isOneToOne: false
      referencedRelation: "services"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "attendance_lists_submitted_by_fkey"
      columns: ["submitted_by"]
isOneToOne: false
      referencedRelation: "logins"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "attendance_lists_taker_id_fkey"
      columns: ["taker_id"]
isOneToOne: false
      referencedRelation: "logins"
      referencedColumns: ["id"]
    }
                  ]
                },"attendance_marks": {
                  Row: {
                    "created_at": string,"id": string,"list_id": string,"member_id": string,"present": boolean,"unit_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"list_id": string,"member_id": string,"present": boolean,"unit_id": string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"list_id"?: string,"member_id"?: string,"present"?: boolean,"unit_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "attendance_marks_list_id_fkey"
      columns: ["list_id"]
isOneToOne: false
      referencedRelation: "attendance_lists"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "attendance_marks_member_id_fkey"
      columns: ["member_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "attendance_marks_unit_id_fkey"
      columns: ["unit_id"]
isOneToOne: false
      referencedRelation: "units"
      referencedColumns: ["id"]
    }
                  ]
                },"audit_log": {
                  Row: {
                    "action": Database["public"]['Enums']["audit_action"],"changed_at": string,"changed_by": string | null,"created_at": string,"id": string,"new_values": Json | null,"old_values": Json | null,"record_id": string,"table_name": string
                  }
                  ComputedFields: never
                  Insert: {
                    "action": Database["public"]['Enums']["audit_action"],"changed_at"?: string,"changed_by"?: string | null,"created_at"?: string,"id"?: string,"new_values"?: Json | null,"old_values"?: Json | null,"record_id": string,"table_name": string
                  }
                  Update: {
                    "action"?: Database["public"]['Enums']["audit_action"],"changed_at"?: string,"changed_by"?: string | null,"created_at"?: string,"id"?: string,"new_values"?: Json | null,"old_values"?: Json | null,"record_id"?: string,"table_name"?: string
                  }
                  Relationships: [
                    
                  ]
                },"branches": {
                  Row: {
                    "active": boolean,"created_at": string,"id": string,"name": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"created_at"?: string,"id"?: string,"name": string,"updated_at"?: string
                  }
                  Update: {
                    "active"?: boolean,"created_at"?: string,"id"?: string,"name"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"departments": {
                  Row: {
                    "active": boolean,"branch_id": string,"created_at": string,"id": string,"name": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"branch_id": string,"created_at"?: string,"id"?: string,"name": string,"updated_at"?: string
                  }
                  Update: {
                    "active"?: boolean,"branch_id"?: string,"created_at"?: string,"id"?: string,"name"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "departments_branch_id_fkey"
      columns: ["branch_id"]
isOneToOne: false
      referencedRelation: "branches"
      referencedColumns: ["id"]
    }
                  ]
                },"event_audiences": {
                  Row: {
                    "created_at": string,"department_id": string | null,"event_id": string,"id": string,"unit_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"department_id"?: string | null,"event_id": string,"id"?: string,"unit_id"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"department_id"?: string | null,"event_id"?: string,"id"?: string,"unit_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "event_audiences_department_id_fkey"
      columns: ["department_id"]
isOneToOne: false
      referencedRelation: "departments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "event_audiences_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "event_audiences_unit_id_fkey"
      columns: ["unit_id"]
isOneToOne: false
      referencedRelation: "units"
      referencedColumns: ["id"]
    }
                  ]
                },"events": {
                  Row: {
                    "branch_id": string,"cancelled_at": string | null,"created_at": string,"created_by": string | null,"details": string | null,"ends_at": string | null,"for_everyone": boolean,"id": string,"place": string | null,"starts_at": string,"title": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "branch_id": string,"cancelled_at"?: string | null,"created_at"?: string,"created_by"?: string | null,"details"?: string | null,"ends_at"?: string | null,"for_everyone"?: boolean,"id"?: string,"place"?: string | null,"starts_at": string,"title": string,"updated_at"?: string
                  }
                  Update: {
                    "branch_id"?: string,"cancelled_at"?: string | null,"created_at"?: string,"created_by"?: string | null,"details"?: string | null,"ends_at"?: string | null,"for_everyone"?: boolean,"id"?: string,"place"?: string | null,"starts_at"?: string,"title"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "events_branch_id_fkey"
      columns: ["branch_id"]
isOneToOne: false
      referencedRelation: "branches"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "events_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "logins"
      referencedColumns: ["id"]
    }
                  ]
                },"follow_up_notes": {
                  Row: {
                    "author_id": string,"body": string,"created_at": string,"follow_up_id": string,"id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "author_id": string,"body": string,"created_at"?: string,"follow_up_id": string,"id"?: string,"updated_at"?: string
                  }
                  Update: {
                    "author_id"?: string,"body"?: string,"created_at"?: string,"follow_up_id"?: string,"id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "follow_up_notes_author_id_fkey"
      columns: ["author_id"]
isOneToOne: false
      referencedRelation: "logins"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "follow_up_notes_follow_up_id_fkey"
      columns: ["follow_up_id"]
isOneToOne: false
      referencedRelation: "follow_ups"
      referencedColumns: ["id"]
    }
                  ]
                },"follow_ups": {
                  Row: {
                    "contacted_at": string | null,"created_at": string,"id": string,"member_id": string,"released_at": string | null,"result": Database["public"]['Enums']["follow_up_result"] | null,"revision": number,"source_list_id": string | null,"suggestion_id": string | null,"taken_at": string | null,"taken_by": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "contacted_at"?: string | null,"created_at"?: string,"id"?: string,"member_id": string,"released_at"?: string | null,"result"?: Database["public"]['Enums']["follow_up_result"] | null,"revision"?: number,"source_list_id"?: string | null,"suggestion_id"?: string | null,"taken_at"?: string | null,"taken_by"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "contacted_at"?: string | null,"created_at"?: string,"id"?: string,"member_id"?: string,"released_at"?: string | null,"result"?: Database["public"]['Enums']["follow_up_result"] | null,"revision"?: number,"source_list_id"?: string | null,"suggestion_id"?: string | null,"taken_at"?: string | null,"taken_by"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "follow_ups_member_id_fkey"
      columns: ["member_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "follow_ups_source_list_id_fkey"
      columns: ["source_list_id"]
isOneToOne: false
      referencedRelation: "attendance_lists"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "follow_ups_suggestion_id_fkey"
      columns: ["suggestion_id"]
isOneToOne: false
      referencedRelation: "absence_suggestions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "follow_ups_taken_by_fkey"
      columns: ["taken_by"]
isOneToOne: false
      referencedRelation: "logins"
      referencedColumns: ["id"]
    }
                  ]
                },"headcounts": {
                  Row: {
                    "count": number,"created_at": string,"entered_by": string | null,"id": string,"service_group": Database["public"]['Enums']["service_group"],"service_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "count": number,"created_at"?: string,"entered_by"?: string | null,"id"?: string,"service_group": Database["public"]['Enums']["service_group"],"service_id": string,"updated_at"?: string
                  }
                  Update: {
                    "count"?: number,"created_at"?: string,"entered_by"?: string | null,"id"?: string,"service_group"?: Database["public"]['Enums']["service_group"],"service_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "headcounts_entered_by_fkey"
      columns: ["entered_by"]
isOneToOne: false
      referencedRelation: "logins"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "headcounts_service_id_fkey"
      columns: ["service_id"]
isOneToOne: false
      referencedRelation: "services"
      referencedColumns: ["id"]
    }
                  ]
                },"login_roles": {
                  Row: {
                    "created_at": string,"id": string,"login_id": string,"role": Database["public"]['Enums']["app_role"]
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"login_id": string,"role": Database["public"]['Enums']["app_role"]
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"login_id"?: string,"role"?: Database["public"]['Enums']["app_role"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "login_roles_login_id_fkey"
      columns: ["login_id"]
isOneToOne: false
      referencedRelation: "logins"
      referencedColumns: ["id"]
    }
                  ]
                },"logins": {
                  Row: {
                    "active": boolean,"branch_id": string,"created_at": string,"email": string,"full_name": string,"id": string,"member_id": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"branch_id": string,"created_at"?: string,"email": string,"full_name": string,"id": string,"member_id"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "active"?: boolean,"branch_id"?: string,"created_at"?: string,"email"?: string,"full_name"?: string,"id"?: string,"member_id"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "logins_branch_id_fkey"
      columns: ["branch_id"]
isOneToOne: false
      referencedRelation: "branches"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "logins_member_id_fkey"
      columns: ["member_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    }
                  ]
                },"member_departments": {
                  Row: {
                    "created_at": string,"department_id": string,"id": string,"member_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"department_id": string,"id"?: string,"member_id": string
                  }
                  Update: {
                    "created_at"?: string,"department_id"?: string,"id"?: string,"member_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "member_departments_department_id_fkey"
      columns: ["department_id"]
isOneToOne: false
      referencedRelation: "departments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "member_departments_member_id_fkey"
      columns: ["member_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    }
                  ]
                },"members": {
                  Row: {
                    "address": string | null,"became_member_on": string | null,"birthday": string | null,"branch_id": string,"created_at": string,"email": string | null,"first_visit_on": string | null,"full_name": string,"gender": Database["public"]['Enums']["gender_type"],"id": string,"inactive_reason": Database["public"]['Enums']["inactive_reason_type"] | null,"phone": string,"phone_owner": Database["public"]['Enums']["phone_owner_type"],"status": Database["public"]['Enums']["member_status"],"unit_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "address"?: string | null,"became_member_on"?: string | null,"birthday"?: string | null,"branch_id": string,"created_at"?: string,"email"?: string | null,"first_visit_on"?: string | null,"full_name": string,"gender": Database["public"]['Enums']["gender_type"],"id"?: string,"inactive_reason"?: Database["public"]['Enums']["inactive_reason_type"] | null,"phone": string,"phone_owner"?: Database["public"]['Enums']["phone_owner_type"],"status"?: Database["public"]['Enums']["member_status"],"unit_id": string,"updated_at"?: string
                  }
                  Update: {
                    "address"?: string | null,"became_member_on"?: string | null,"birthday"?: string | null,"branch_id"?: string,"created_at"?: string,"email"?: string | null,"first_visit_on"?: string | null,"full_name"?: string,"gender"?: Database["public"]['Enums']["gender_type"],"id"?: string,"inactive_reason"?: Database["public"]['Enums']["inactive_reason_type"] | null,"phone"?: string,"phone_owner"?: Database["public"]['Enums']["phone_owner_type"],"status"?: Database["public"]['Enums']["member_status"],"unit_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "members_branch_id_fkey"
      columns: ["branch_id"]
isOneToOne: false
      referencedRelation: "branches"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "members_unit_id_fkey"
      columns: ["unit_id"]
isOneToOne: false
      referencedRelation: "units"
      referencedColumns: ["id"]
    }
                  ]
                },"notifications": {
                  Row: {
                    "attempts": number,"body": string,"created_at": string,"dedupe_key": string,"email_status": Database["public"]['Enums']["delivery_status"],"id": string,"kind": Database["public"]['Enums']["notification_kind"],"link": string | null,"push_status": Database["public"]['Enums']["delivery_status"],"read_at": string | null,"recipient_login_id": string,"send_at": string,"title": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attempts"?: number,"body": string,"created_at"?: string,"dedupe_key": string,"email_status"?: Database["public"]['Enums']["delivery_status"],"id"?: string,"kind": Database["public"]['Enums']["notification_kind"],"link"?: string | null,"push_status"?: Database["public"]['Enums']["delivery_status"],"read_at"?: string | null,"recipient_login_id": string,"send_at": string,"title": string,"updated_at"?: string
                  }
                  Update: {
                    "attempts"?: number,"body"?: string,"created_at"?: string,"dedupe_key"?: string,"email_status"?: Database["public"]['Enums']["delivery_status"],"id"?: string,"kind"?: Database["public"]['Enums']["notification_kind"],"link"?: string | null,"push_status"?: Database["public"]['Enums']["delivery_status"],"read_at"?: string | null,"recipient_login_id"?: string,"send_at"?: string,"title"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "notifications_recipient_login_id_fkey"
      columns: ["recipient_login_id"]
isOneToOne: false
      referencedRelation: "logins"
      referencedColumns: ["id"]
    }
                  ]
                },"push_subscriptions": {
                  Row: {
                    "auth": string,"created_at": string,"device_description": string | null,"endpoint": string,"id": string,"login_id": string,"p256dh": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "auth": string,"created_at"?: string,"device_description"?: string | null,"endpoint": string,"id"?: string,"login_id": string,"p256dh": string,"updated_at"?: string
                  }
                  Update: {
                    "auth"?: string,"created_at"?: string,"device_description"?: string | null,"endpoint"?: string,"id"?: string,"login_id"?: string,"p256dh"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "push_subscriptions_login_id_fkey"
      columns: ["login_id"]
isOneToOne: false
      referencedRelation: "logins"
      referencedColumns: ["id"]
    }
                  ]
                },"registrations": {
                  Row: {
                    "address": string | null,"birthday": string | null,"branch_id": string,"created_at": string,"created_member_id": string | null,"email": string | null,"first_visit_on": string | null,"full_name": string,"gender": Database["public"]['Enums']["gender_type"],"id": string,"phone": string,"phone_owner": Database["public"]['Enums']["phone_owner_type"],"possible_match_member_id": string | null,"reviewed_at": string | null,"reviewed_by": string | null,"service_group": Database["public"]['Enums']["service_group"],"service_id": string | null,"status": Database["public"]['Enums']["registration_status"],"submission_id": string,"unit_id": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "address"?: string | null,"birthday"?: string | null,"branch_id": string,"created_at"?: string,"created_member_id"?: string | null,"email"?: string | null,"first_visit_on"?: string | null,"full_name": string,"gender": Database["public"]['Enums']["gender_type"],"id"?: string,"phone": string,"phone_owner"?: Database["public"]['Enums']["phone_owner_type"],"possible_match_member_id"?: string | null,"reviewed_at"?: string | null,"reviewed_by"?: string | null,"service_group": Database["public"]['Enums']["service_group"],"service_id"?: string | null,"status"?: Database["public"]['Enums']["registration_status"],"submission_id": string,"unit_id"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "address"?: string | null,"birthday"?: string | null,"branch_id"?: string,"created_at"?: string,"created_member_id"?: string | null,"email"?: string | null,"first_visit_on"?: string | null,"full_name"?: string,"gender"?: Database["public"]['Enums']["gender_type"],"id"?: string,"phone"?: string,"phone_owner"?: Database["public"]['Enums']["phone_owner_type"],"possible_match_member_id"?: string | null,"reviewed_at"?: string | null,"reviewed_by"?: string | null,"service_group"?: Database["public"]['Enums']["service_group"],"service_id"?: string | null,"status"?: Database["public"]['Enums']["registration_status"],"submission_id"?: string,"unit_id"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "registrations_branch_id_fkey"
      columns: ["branch_id"]
isOneToOne: false
      referencedRelation: "branches"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "registrations_created_member_id_fkey"
      columns: ["created_member_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "registrations_possible_match_member_id_fkey"
      columns: ["possible_match_member_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "registrations_reviewed_by_fkey"
      columns: ["reviewed_by"]
isOneToOne: false
      referencedRelation: "logins"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "registrations_service_id_fkey"
      columns: ["service_id"]
isOneToOne: false
      referencedRelation: "services"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "registrations_unit_id_fkey"
      columns: ["unit_id"]
isOneToOne: false
      referencedRelation: "units"
      referencedColumns: ["id"]
    }
                  ]
                },"roster_entries": {
                  Row: {
                    "activity_id": string,"created_at": string,"id": string,"login_id": string,"note": string | null,"service_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "activity_id": string,"created_at"?: string,"id"?: string,"login_id": string,"note"?: string | null,"service_id": string,"updated_at"?: string
                  }
                  Update: {
                    "activity_id"?: string,"created_at"?: string,"id"?: string,"login_id"?: string,"note"?: string | null,"service_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "roster_entries_activity_id_fkey"
      columns: ["activity_id"]
isOneToOne: false
      referencedRelation: "activities"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "roster_entries_login_id_fkey"
      columns: ["login_id"]
isOneToOne: false
      referencedRelation: "logins"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "roster_entries_service_id_fkey"
      columns: ["service_id"]
isOneToOne: false
      referencedRelation: "services"
      referencedColumns: ["id"]
    }
                  ]
                },"services": {
                  Row: {
                    "branch_id": string,"created_at": string,"id": string,"kind": Database["public"]['Enums']["service_kind"],"name": string,"service_date": string,"start_time": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "branch_id": string,"created_at"?: string,"id"?: string,"kind": Database["public"]['Enums']["service_kind"],"name": string,"service_date": string,"start_time"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "branch_id"?: string,"created_at"?: string,"id"?: string,"kind"?: Database["public"]['Enums']["service_kind"],"name"?: string,"service_date"?: string,"start_time"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "services_branch_id_fkey"
      columns: ["branch_id"]
isOneToOne: false
      referencedRelation: "branches"
      referencedColumns: ["id"]
    }
                  ]
                },"settings": {
                  Row: {
                    "alert_delay_hours": number,"branch_id": string,"check_in_missed": number,"created_at": string,"first_timer_streak": number,"id": string,"long_absent_missed": number,"max_suggestions": number,"regular_min_attended": number,"regular_window": number,"rest_days": number,"short_history_min_percent": number,"short_history_min_sundays": number,"slipping_missed": number,"slipping_window": number,"timezone": string,"updated_at": string,"urgent_missed": number
                  }
                  ComputedFields: never
                  Insert: {
                    "alert_delay_hours"?: number,"branch_id": string,"check_in_missed"?: number,"created_at"?: string,"first_timer_streak"?: number,"id"?: string,"long_absent_missed"?: number,"max_suggestions"?: number,"regular_min_attended"?: number,"regular_window"?: number,"rest_days"?: number,"short_history_min_percent"?: number,"short_history_min_sundays"?: number,"slipping_missed"?: number,"slipping_window"?: number,"timezone"?: string,"updated_at"?: string,"urgent_missed"?: number
                  }
                  Update: {
                    "alert_delay_hours"?: number,"branch_id"?: string,"check_in_missed"?: number,"created_at"?: string,"first_timer_streak"?: number,"id"?: string,"long_absent_missed"?: number,"max_suggestions"?: number,"regular_min_attended"?: number,"regular_window"?: number,"rest_days"?: number,"short_history_min_percent"?: number,"short_history_min_sundays"?: number,"slipping_missed"?: number,"slipping_window"?: number,"timezone"?: string,"updated_at"?: string,"urgent_missed"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "settings_branch_id_fkey"
      columns: ["branch_id"]
isOneToOne: true
      referencedRelation: "branches"
      referencedColumns: ["id"]
    }
                  ]
                },"special_dates": {
                  Row: {
                    "created_at": string,"date": string,"id": string,"kind": Database["public"]['Enums']["special_date_kind"],"label": string,"member_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"date": string,"id"?: string,"kind": Database["public"]['Enums']["special_date_kind"],"label": string,"member_id": string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"date"?: string,"id"?: string,"kind"?: Database["public"]['Enums']["special_date_kind"],"label"?: string,"member_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "special_dates_member_id_fkey"
      columns: ["member_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    }
                  ]
                },"titles": {
                  Row: {
                    "created_at": string,"department_id": string | null,"ends_on": string | null,"id": string,"level": Database["public"]['Enums']["title_level"],"member_id": string,"name": string,"starts_on": string,"unit_id": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"department_id"?: string | null,"ends_on"?: string | null,"id"?: string,"level"?: Database["public"]['Enums']["title_level"],"member_id": string,"name": string,"starts_on": string,"unit_id"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"department_id"?: string | null,"ends_on"?: string | null,"id"?: string,"level"?: Database["public"]['Enums']["title_level"],"member_id"?: string,"name"?: string,"starts_on"?: string,"unit_id"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "titles_department_id_fkey"
      columns: ["department_id"]
isOneToOne: false
      referencedRelation: "departments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "titles_member_id_fkey"
      columns: ["member_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "titles_unit_id_fkey"
      columns: ["unit_id"]
isOneToOne: false
      referencedRelation: "units"
      referencedColumns: ["id"]
    }
                  ]
                },"unit_leaders": {
                  Row: {
                    "created_at": string,"id": string,"login_id": string,"unit_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"login_id": string,"unit_id": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"login_id"?: string,"unit_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "unit_leaders_login_id_fkey"
      columns: ["login_id"]
isOneToOne: false
      referencedRelation: "logins"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "unit_leaders_unit_id_fkey"
      columns: ["unit_id"]
isOneToOne: false
      referencedRelation: "units"
      referencedColumns: ["id"]
    }
                  ]
                },"units": {
                  Row: {
                    "branch_id": string,"created_at": string,"id": string,"name": string,"required_gender": Database["public"]['Enums']["gender_type"] | null,"service_group": Database["public"]['Enums']["service_group"],"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "branch_id": string,"created_at"?: string,"id"?: string,"name": string,"required_gender"?: Database["public"]['Enums']["gender_type"] | null,"service_group": Database["public"]['Enums']["service_group"],"updated_at"?: string
                  }
                  Update: {
                    "branch_id"?: string,"created_at"?: string,"id"?: string,"name"?: string,"required_gender"?: Database["public"]['Enums']["gender_type"] | null,"service_group"?: Database["public"]['Enums']["service_group"],"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "units_branch_id_fkey"
      columns: ["branch_id"]
isOneToOne: false
      referencedRelation: "branches"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "admin_add_roster_entry":
{ Args: { "p_activity_id": string,"p_login_id": string,"p_note"?: string,"p_service_id": string }; Returns: Json
                           },
"admin_approve_attendance_list":
{ Args: { "p_expected_revision": number,"p_list_id": string }; Returns: number
                           },
"admin_assign_attendance_taker":
{ Args: { "p_list_id": string,"p_taker_id": string }; Returns: undefined
                           },
"admin_cancel_event":
{ Args: { "p_event_id": string }; Returns: Json
                           },
"admin_confirm_registration_existing":
{ Args: { "p_member_id": string,"p_registration_id": string }; Returns: undefined
                           },
"admin_confirm_registration_new":
{ Args: { "p_address": string,"p_birthday": string,"p_email": string,"p_first_visit_on": string,"p_full_name": string,"p_gender": Database["public"]['Enums']["gender_type"],"p_phone": string,"p_phone_owner": Database["public"]['Enums']["phone_owner_type"],"p_registration_id": string,"p_unit_id": string }; Returns: string
                           },
"admin_copy_roster_month":
{ Args: { "p_source_month": number,"p_source_year": number,"p_target_month": number,"p_target_year": number }; Returns: Json
                           },
"admin_create_event":
{ Args: { "p_department_ids": (string)[],"p_details": string,"p_ends_at": string,"p_for_everyone": boolean,"p_place": string,"p_starts_at": string,"p_title": string,"p_unit_ids": (string)[] }; Returns: Json
                           },
"admin_delete_special_date":
{ Args: { "p_special_date_id": string }; Returns: undefined
                           },
"admin_events_list":
{ Args: { "p_include_cancelled"?: boolean }; Returns: {
              "audiences": Json,"cancelled_at": string,"details": string,"ends_at": string,"for_everyone": boolean,"id": string,"place": string,"starts_at": string,"title": string
            }[]
                           },
"admin_list_activities":
{ Args: { "p_include_inactive"?: boolean }; Returns: {
              "active": boolean,"id": string,"name": string,"sort_order": number
            }[]
                           },
"admin_list_logins":
{ Args: Record<PropertyKey, never>; Returns: {
              "active": boolean,"branch_id": string,"email": string,"full_name": string,"login_id": string,"member_id": string,"roles": (Database["public"]['Enums']["app_role"])[],"unit_ids": (string)[]
            }[]
                           },
"admin_prepare_sunday":
{ Args: { "p_service_date": string }; Returns: string
                           },
"admin_registration_queue":
{ Args: Record<PropertyKey, never>; Returns: {
              "address": string,"birthday": string,"branch_id": string,"created_at": string,"email": string,"first_visit_on": string,"full_name": string,"gender": Database["public"]['Enums']["gender_type"],"id": string,"likely_matches": Json,"phone": string,"phone_owner": Database["public"]['Enums']["phone_owner_type"],"possible_match_member_id": string,"service_group": Database["public"]['Enums']["service_group"],"submission_id": string,"unit_id": string
            }[]
                           },
"admin_reject_registration":
{ Args: { "p_registration_id": string }; Returns: undefined
                           },
"admin_remove_roster_entry":
{ Args: { "p_entry_id": string }; Returns: Json
                           },
"admin_reopen_attendance_list":
{ Args: { "p_list_id": string }; Returns: undefined
                           },
"admin_save_activity":
{ Args: { "p_active": boolean,"p_id"?: string,"p_name": string,"p_sort_order": number }; Returns: Json
                           },
"admin_save_login":
{ Args: { "p_branch_id": string,"p_email": string,"p_full_name": string,"p_login_id": string,"p_member_id": string,"p_roles": (Database["public"]['Enums']["app_role"])[],"p_unit_ids": (string)[] }; Returns: undefined
                           },
"admin_set_login_active":
{ Args: { "p_active": boolean,"p_login_id": string }; Returns: undefined
                           },
"admin_update_roster_entry":
{ Args: { "p_activity_id": string,"p_entry_id": string,"p_login_id": string,"p_note"?: string }; Returns: Json
                           },
"attendance_active_takers":
{ Args: Record<PropertyKey, never>; Returns: {
              "full_name": string,"login_id": string
            }[]
                           },
"attendance_approved_list_people":
{ Args: { "p_list_id": string }; Returns: {
              "full_name": string,"member_id": string,"member_status": Database["public"]['Enums']["member_status"],"present": boolean,"unit_id": string,"unit_name": string
            }[]
                           },
"attendance_approved_sunday_totals":
{ Args: Record<PropertyKey, never>; Returns: {
              "present_count": number,"service_date": string,"service_group": Database["public"]['Enums']["service_group"],"unit_id": string,"unit_name": string
            }[]
                           },
"attendance_confirm_list":
{ Args: { "p_list_id": string }; Returns: undefined
                           },
"attendance_dashboard_lists":
{ Args: Record<PropertyKey, never>; Returns: {
              "assigned_at": string,"list_id": string,"list_status": Database["public"]['Enums']["attendance_list_status"],"pending_registrations": number,"received_at": string,"revision": number,"service_date": string,"service_group": Database["public"]['Enums']["service_group"],"service_id": string,"submitted_at": string,"taker_id": string,"taker_name": string,"uploaded_late": boolean
            }[]
                           },
"attendance_list_people":
{ Args: { "p_list_id": string }; Returns: {
              "full_name": string,"member_id": string,"member_status": Database["public"]['Enums']["member_status"],"present": boolean,"unit_id": string,"unit_name": string
            }[]
                           },
"attendance_list_summary":
{ Args: { "p_list_id": string }; Returns: {
              "list_id": string,"list_status": Database["public"]['Enums']["attendance_list_status"],"pending_registrations": number,"received_at": string,"revision": number,"service_date": string,"service_group": Database["public"]['Enums']["service_group"],"service_id": string,"submitted_at": string,"taker_id": string,"taker_name": string,"uploaded_late": boolean
            }[]
                           },
"attendance_other_service_headcounts":
{ Args: Record<PropertyKey, never>; Returns: {
              "adults": number,"children": number,"service_date": string,"service_id": string,"service_kind": Database["public"]['Enums']["service_kind"],"service_name": string,"teens": number
            }[]
                           },
"attendance_save_headcounts":
{ Args: { "p_adults": number,"p_children": number,"p_service_id": string,"p_teens": number }; Returns: undefined
                           },
"attendance_submit_list":
{ Args: { "p_expected_revision"?: number,"p_finished_at": string,"p_list_id": string,"p_member_ids": (string)[],"p_submission_id": string }; Returns: Json
                           },
"dashboard_attendance_by_department":
{ Args: Record<PropertyKey, never>; Returns: {
              "department_id": string,"department_name": string,"members": number,"percent": number,"present": number
            }[]
                           },
"dashboard_attendance_by_unit":
{ Args: Record<PropertyKey, never>; Returns: {
              "members": number,"percent": number,"present": number,"unit_id": string,"unit_name": string
            }[]
                           },
"dashboard_overview":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"dashboard_sunday_trend":
{ Args: { "p_count"?: number }; Returns: {
              "adults": number,"children": number,"service_date": string,"teens": number,"total": number
            }[]
                           },
"dashboard_this_week":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"events_for_me":
{ Args: Record<PropertyKey, never>; Returns: {
              "audiences": Json,"details": string,"ends_at": string,"for_everyone": boolean,"id": string,"place": string,"starts_at": string,"title": string
            }[]
                           },
"health_check":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"members_import_row":
{ Args: { "p_address"?: string,"p_birthday"?: string,"p_departments"?: (string)[],"p_email"?: string,"p_full_name": string,"p_gender": Database["public"]['Enums']["gender_type"],"p_phone": string,"p_phone_owner"?: Database["public"]['Enums']["phone_owner_type"],"p_unit": string }; Returns: string
                           },
"notifications_due":
{ Args: { "p_channel": string,"p_limit"?: number }; Returns: {
              "body": string,"email": string,"full_name": string,"id": string,"kind": Database["public"]['Enums']["notification_kind"],"link": string,"recipient_login_id": string,"send_at": string,"title": string
            }[]
                           },
"notifications_for_me":
{ Args: { "p_limit"?: number }; Returns: {
              "body": string,"id": string,"kind": Database["public"]['Enums']["notification_kind"],"link": string,"read_at": string,"send_at": string,"title": string
            }[]
                           },
"notifications_generate":
{ Args: { "p_now"?: string }; Returns: Json
                           },
"notifications_mark_all_read":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"notifications_mark_delivered":
{ Args: { "p_channel": string,"p_error"?: string,"p_id": string,"p_status": Database["public"]['Enums']["delivery_status"] }; Returns: Json
                           },
"notifications_mark_read":
{ Args: { "p_id": string }; Returns: Json
                           },
"notifications_push_targets":
{ Args: { "p_login_id": string }; Returns: {
              "auth": string,"endpoint": string,"p256dh": string
            }[]
                           },
"notifications_unread_count":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"roster_for_month":
{ Args: { "p_month": number,"p_year": number }; Returns: {
              "activity_id": string,"activity_name": string,"entry_id": string,"login_id": string,"login_name": string,"note": string,"service_date": string,"service_id": string,"service_kind": Database["public"]['Enums']["service_kind"],"service_name": string,"start_time": string
            }[]
                           },
"search_members":
{ Args: { "p_department_id"?: string,"p_page"?: number,"p_query"?: string,"p_status"?: Database["public"]['Enums']["member_status"],"p_title"?: string,"p_unit_id"?: string }; Returns: {
              "address": string | null,
"became_member_on": string | null,
"birthday": string | null,
"branch_id": string,
"created_at": string,
"email": string | null,
"first_visit_on": string | null,
"full_name": string,
"gender": Database["public"]['Enums']["gender_type"],
"id": string,
"inactive_reason": Database["public"]['Enums']["inactive_reason_type"] | null,
"phone": string,
"phone_owner": Database["public"]['Enums']["phone_owner_type"],
"status": Database["public"]['Enums']["member_status"],
"unit_id": string,
"updated_at": string
            }[]
                          SetofOptions: {
        from: "*"
        to: "members"
        isOneToOne: false
        isSetofReturn: true
      } },
"submit_registration":
{ Args: { "p_address": string,"p_birthday": string,"p_email": string,"p_full_name": string,"p_gender": Database["public"]['Enums']["gender_type"],"p_phone": string,"p_service_group": Database["public"]['Enums']["service_group"],"p_submission_id": string }; Returns: undefined
                           },
"welfare_add_follow_up_note":
{ Args: { "p_body": string,"p_follow_up_id": string }; Returns: Json
                           },
"welfare_latest_list":
{ Args: { "p_service_group": Database["public"]['Enums']["service_group"] }; Returns: {
              "list_id": string,"reopened_date": string,"service_date": string
            }[]
                           },
"welfare_list_absentees":
{ Args: { "p_list_id": string,"p_unit_id"?: string }; Returns: {
              "attended_before": number,"category": Database["public"]['Enums']["absence_category"],"full_name": string,"member_id": string,"member_status": Database["public"]['Enums']["member_status"],"missed_in_a_row": number,"open_follow_up_id": string,"open_taken_by": string,"open_taken_by_name": string,"phone": string,"phone_owner": Database["public"]['Enums']["phone_owner_type"],"result": Database["public"]['Enums']["follow_up_result"],"result_contacted_at": string,"result_follow_up_id": string,"result_recorded_by": string,"result_recorded_by_name": string,"suggestion_rank": number,"sundays_before": number,"unit_id": string,"unit_name": string
            }[]
                           },
"welfare_member_details":
{ Args: { "p_member_id": string }; Returns: {
              "full_name": string,"member_id": string,"member_status": Database["public"]['Enums']["member_status"],"phone": string,"phone_owner": Database["public"]['Enums']["phone_owner_type"],"service_group": Database["public"]['Enums']["service_group"],"unit_id": string,"unit_name": string
            }[]
                           },
"welfare_member_follow_ups":
{ Args: { "p_member_id": string }; Returns: {
              "contacted_at": string,"follow_up_id": string,"released_at": string,"result": Database["public"]['Enums']["follow_up_result"],"revision": number,"source_service_date": string,"taken_at": string,"taken_by": string,"taken_by_name": string
            }[]
                           },
"welfare_member_notes":
{ Args: { "p_member_id": string }; Returns: {
              "author_id": string,"author_name": string,"body": string,"created_at": string,"follow_up_id": string,"note_id": string
            }[]
                           },
"welfare_member_sundays":
{ Args: { "p_member_id": string }; Returns: {
              "present": boolean,"service_date": string
            }[]
                           },
"welfare_open_follow_ups":
{ Args: { "p_service_group": Database["public"]['Enums']["service_group"],"p_unit_id"?: string }; Returns: {
              "follow_up_id": string,"full_name": string,"member_id": string,"phone": string,"phone_owner": Database["public"]['Enums']["phone_owner_type"],"revision": number,"source_list_id": string,"source_service_date": string,"taken_at": string,"taken_by": string,"taken_by_name": string,"unit_id": string,"unit_name": string
            }[]
                           },
"welfare_record_follow_up_result":
{ Args: { "p_expected_revision": number,"p_follow_up_id": string,"p_result": Database["public"]['Enums']["follow_up_result"] }; Returns: Json
                           },
"welfare_release_follow_up":
{ Args: { "p_expected_revision": number,"p_follow_up_id": string }; Returns: Json
                           },
"welfare_take_follow_up":
{ Args: { "p_list_id": string,"p_member_id": string }; Returns: Json
                           },
"welfare_units":
{ Args: Record<PropertyKey, never>; Returns: {
              "service_group": Database["public"]['Enums']["service_group"],"unit_id": string,"unit_name": string
            }[]
                           }
          }
          Enums: {
            "absence_category": "urgent"|"new"|"check_in"|"slipping"|"long_absent","app_role": "super_admin"|"attendance_taker"|"editor"|"welfare"|"viewer","attendance_list_status": "open"|"confirmed"|"submitted"|"approved","audit_action": "INSERT"|"UPDATE"|"DELETE","delivery_status": "pending"|"sent"|"failed"|"skipped"|"cancelled","follow_up_result": "reached"|"no_answer"|"travelling"|"sick"|"needs_visit"|"moved_away","gender_type": "male"|"female","inactive_reason_type": "moved_away"|"passed_away"|"other","member_status": "first_timer"|"member"|"inactive","notification_kind": "duty_reminder"|"special_date"|"event"|"absentees"|"pending_approval"|"taker_assignment","phone_owner_type": "self"|"parent","registration_status": "pending"|"confirmed"|"rejected","service_group": "adults"|"teens"|"children","service_kind": "sunday"|"midweek"|"friday"|"other","special_date_kind": "wedding_anniversary"|"other","title_level": "leader"|"assistant"|"other"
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
            "absence_category": ["urgent", "new", "check_in", "slipping", "long_absent"],"app_role": ["super_admin", "attendance_taker", "editor", "welfare", "viewer"],"attendance_list_status": ["open", "confirmed", "submitted", "approved"],"audit_action": ["INSERT", "UPDATE", "DELETE"],"delivery_status": ["pending", "sent", "failed", "skipped", "cancelled"],"follow_up_result": ["reached", "no_answer", "travelling", "sick", "needs_visit", "moved_away"],"gender_type": ["male", "female"],"inactive_reason_type": ["moved_away", "passed_away", "other"],"member_status": ["first_timer", "member", "inactive"],"notification_kind": ["duty_reminder", "special_date", "event", "absentees", "pending_approval", "taker_assignment"],"phone_owner_type": ["self", "parent"],"registration_status": ["pending", "confirmed", "rejected"],"service_group": ["adults", "teens", "children"],"service_kind": ["sunday", "midweek", "friday", "other"],"special_date_kind": ["wedding_anniversary", "other"],"title_level": ["leader", "assistant", "other"]
          }
        }
} as const
