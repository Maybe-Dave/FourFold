import type { Database, Json } from "./database.types";

type FunctionOverrides = {
  submit_registration: {
    Args: {
      p_submission_id: string;
      p_service_group: Database["public"]["Enums"]["service_group"];
      p_full_name: string;
      p_phone: string;
      p_gender: Database["public"]["Enums"]["gender_type"];
      p_birthday: string | null;
      p_address: string | null;
      p_email: string | null;
    };
    Returns: undefined;
  };
  admin_registration_queue: {
    Args: Record<PropertyKey, never>;
    Returns: {
      id: string;
      branch_id: string;
      service_group: Database["public"]["Enums"]["service_group"];
      full_name: string;
      phone: string;
      phone_owner: Database["public"]["Enums"]["phone_owner_type"];
      gender: Database["public"]["Enums"]["gender_type"];
      birthday: string | null;
      address: string | null;
      email: string | null;
      unit_id: string | null;
      first_visit_on: string | null;
      submission_id: string;
      possible_match_member_id: string | null;
      created_at: string;
      likely_matches: Json;
    }[];
  };
  admin_confirm_registration_new: {
    Args: {
      p_registration_id: string;
      p_full_name: string;
      p_phone: string;
      p_phone_owner: Database["public"]["Enums"]["phone_owner_type"];
      p_gender: Database["public"]["Enums"]["gender_type"];
      p_birthday: string | null;
      p_address: string | null;
      p_email: string | null;
      p_unit_id: string;
      p_first_visit_on: string | null;
    };
    Returns: string;
  };
  admin_confirm_registration_existing: {
    Args: { p_registration_id: string; p_member_id: string };
    Returns: undefined;
  };
  admin_reject_registration: {
    Args: { p_registration_id: string };
    Returns: undefined;
  };
  admin_delete_special_date: {
    Args: { p_special_date_id: string };
    Returns: undefined;
  };
  search_members: {
    Args: {
      p_query: string | null;
      p_unit_id: string | null;
      p_department_id: string | null;
      p_title: string | null;
      p_status: Database["public"]["Enums"]["member_status"] | null;
      p_page: number;
    };
    Returns: Database["public"]["Tables"]["members"]["Row"][];
  };
  admin_save_login: {
    Args: Omit<
      Database["public"]["Functions"]["admin_save_login"]["Args"],
      "p_member_id"
    > & { p_member_id: string | null };
    Returns: Database["public"]["Functions"]["admin_save_login"]["Returns"];
  };
  admin_list_logins: {
    Args: Database["public"]["Functions"]["admin_list_logins"]["Args"];
    Returns: Array<
      Omit<
        Database["public"]["Functions"]["admin_list_logins"]["Returns"][number],
        "member_id"
      > & { member_id: string | null }
    >;
  };
  admin_prepare_sunday: {
    Args: { p_service_date: string };
    Returns: string;
  };
  admin_assign_attendance_taker: {
    Args: { p_list_id: string; p_taker_id: string };
    Returns: undefined;
  };
  attendance_confirm_list: {
    Args: { p_list_id: string };
    Returns: undefined;
  };
  attendance_dashboard_lists: {
    Args: Record<PropertyKey, never>;
    Returns: {
    list_id: string;
    service_id: string;
    service_date: string;
    service_group: Database["public"]["Enums"]["service_group"];
    list_status: Database["public"]["Enums"]["attendance_list_status"];
    taker_id: string | null;
    taker_name: string | null;
    assigned_at: string | null;
    submitted_at: string | null;
    received_at: string | null;
    uploaded_late: boolean;
    revision: number;
    pending_registrations: number;
    }[];
  };
  attendance_active_takers: {
    Args: Record<PropertyKey, never>;
    Returns: { login_id: string; full_name: string }[];
  };
  attendance_list_summary: {
    Args: { p_list_id: string };
    Returns: {
    list_id: string;
    service_id: string;
    service_date: string;
    service_group: Database["public"]["Enums"]["service_group"];
    list_status: Database["public"]["Enums"]["attendance_list_status"];
    taker_id: string | null;
    taker_name: string | null;
    submitted_at: string | null;
    received_at: string | null;
    uploaded_late: boolean;
    revision: number;
    pending_registrations: number;
    }[];
  };
  attendance_list_people: {
    Args: { p_list_id: string };
    Returns: AttendancePerson[];
  };
  attendance_approved_list_people: {
    Args: { p_list_id: string };
    Returns: AttendancePerson[];
  };
  attendance_submit_list: {
    Args: {
    p_list_id: string;
    p_submission_id: string;
    p_member_ids: string[];
    p_finished_at: string;
    p_expected_revision?: number | null;
    };
    Returns: Json;
  };
  admin_approve_attendance_list: {
    Args: { p_list_id: string; p_expected_revision: number };
    Returns: number;
  };
  admin_reopen_attendance_list: {
    Args: { p_list_id: string };
    Returns: undefined;
  };
  attendance_save_headcounts: {
    Args: {
    p_service_id: string;
    p_adults: number;
    p_teens: number;
    p_children: number;
    };
    Returns: undefined;
  };
  attendance_other_service_headcounts: {
    Args: Record<PropertyKey, never>;
    Returns: {
    service_id: string;
    service_date: string;
    service_kind: Database["public"]["Enums"]["service_kind"];
    service_name: string;
    adults: number | null;
    teens: number | null;
    children: number | null;
    }[];
  };
  attendance_approved_sunday_totals: {
    Args: Record<PropertyKey, never>;
    Returns: {
    service_date: string;
    service_group: Database["public"]["Enums"]["service_group"];
    unit_id: string | null;
    unit_name: string | null;
    present_count: number;
    }[];
  };
  welfare_units: {
    Args: Record<PropertyKey, never>;
    Returns: {
      unit_id: string;
      unit_name: string;
      service_group: Database["public"]["Enums"]["service_group"];
    }[];
  };
  welfare_latest_list: {
    Args: {
      p_service_group: Database["public"]["Enums"]["service_group"];
    };
    Returns: {
      list_id: string;
      service_date: string;
      reopened_date: string | null;
    }[];
  };
  welfare_list_absentees: {
    Args: { p_list_id: string; p_unit_id?: string | null };
    Returns: {
      member_id: string;
      full_name: string;
      unit_id: string;
      unit_name: string;
      member_status: Database["public"]["Enums"]["member_status"];
      phone: string;
      phone_owner: Database["public"]["Enums"]["phone_owner_type"];
      category: Database["public"]["Enums"]["absence_category"] | null;
      missed_in_a_row: number | null;
      attended_before: number | null;
      sundays_before: number | null;
      suggestion_rank: number | null;
      open_follow_up_id: string | null;
      open_taken_by: string | null;
      open_taken_by_name: string | null;
    }[];
  };
  welfare_open_follow_ups: {
    Args: {
      p_service_group: Database["public"]["Enums"]["service_group"];
      p_unit_id?: string | null;
    };
    Returns: {
      follow_up_id: string;
      member_id: string;
      full_name: string;
      unit_id: string;
      unit_name: string;
      phone: string;
      phone_owner: Database["public"]["Enums"]["phone_owner_type"];
      source_list_id: string | null;
      source_service_date: string | null;
      taken_by: string;
      taken_by_name: string | null;
      taken_at: string;
      revision: number;
    }[];
  };
  welfare_member_details: {
    Args: { p_member_id: string };
    Returns: {
      member_id: string;
      full_name: string;
      unit_id: string;
      unit_name: string;
      service_group: Database["public"]["Enums"]["service_group"];
      member_status: Database["public"]["Enums"]["member_status"];
      phone: string;
      phone_owner: Database["public"]["Enums"]["phone_owner_type"];
    }[];
  };
  welfare_member_sundays: {
    Args: { p_member_id: string };
    Returns: { service_date: string; present: boolean }[];
  };
  welfare_member_follow_ups: {
    Args: { p_member_id: string };
    Returns: {
      follow_up_id: string;
      source_service_date: string | null;
      taken_by: string;
      taken_by_name: string | null;
      taken_at: string;
      released_at: string | null;
      result: Database["public"]["Enums"]["follow_up_result"] | null;
      contacted_at: string | null;
      revision: number;
    }[];
  };
  welfare_member_notes: {
    Args: { p_member_id: string };
    Returns: {
      note_id: string;
      follow_up_id: string;
      body: string;
      author_id: string;
      author_name: string;
      created_at: string;
    }[];
  };
  welfare_take_follow_up: {
    Args: { p_list_id: string; p_member_id: string };
    Returns: Json;
  };
  welfare_release_follow_up: {
    Args: { p_follow_up_id: string; p_expected_revision: number };
    Returns: Json;
  };
  welfare_record_follow_up_result: {
    Args: {
      p_follow_up_id: string;
      p_result: Database["public"]["Enums"]["follow_up_result"];
      p_expected_revision: number;
    };
    Returns: Json;
  };
  welfare_add_follow_up_note: {
    Args: {
      p_follow_up_id: string;
      p_body: string;
    };
    Returns: Json;
  };
  admin_list_activities: {
    Args: { p_include_inactive?: boolean };
    Returns: Array<{
      id: string;
      name: string;
      active: boolean;
      sort_order: number;
    }>;
  };
  admin_save_activity: {
    Args: {
      p_name: string;
      p_sort_order: number;
      p_active: boolean;
      p_id?: string | null;
    };
    Returns: Json;
  };
  roster_for_month: {
    Args: { p_year: number; p_month: number };
    Returns: Array<{
      service_id: string;
      service_date: string;
      service_kind: Database["public"]["Enums"]["service_kind"];
      service_name: string;
      start_time: string | null;
      entry_id: string | null;
      activity_id: string | null;
      activity_name: string | null;
      login_id: string | null;
      login_name: string | null;
      note: string | null;
    }>;
  };
  admin_add_roster_entry: {
    Args: {
      p_service_id: string;
      p_activity_id: string;
      p_login_id: string;
      p_note?: string | null;
    };
    Returns: Json;
  };
  admin_update_roster_entry: {
    Args: {
      p_entry_id: string;
      p_activity_id: string;
      p_login_id: string;
      p_note?: string | null;
    };
    Returns: Json;
  };
  admin_remove_roster_entry: {
    Args: { p_entry_id: string };
    Returns: Json;
  };
  admin_copy_roster_month: {
    Args: {
      p_source_year: number;
      p_source_month: number;
      p_target_year: number;
      p_target_month: number;
    };
    Returns: Json;
  };
  admin_events_list: {
    Args: { p_include_cancelled?: boolean };
    Returns: Array<{
      id: string;
      title: string;
      details: string | null;
      place: string | null;
      starts_at: string;
      ends_at: string | null;
      for_everyone: boolean;
      cancelled_at: string | null;
      audiences: EventAudience[];
    }>;
  };
  events_for_me: {
    Args: Record<PropertyKey, never>;
    Returns: Array<{
      id: string;
      title: string;
      details: string | null;
      place: string | null;
      starts_at: string;
      ends_at: string | null;
      for_everyone: boolean;
      audiences: EventAudience[];
    }>;
  };
  admin_create_event: {
    Args: {
      p_title: string;
      p_details: string | null;
      p_place: string | null;
      p_starts_at: string;
      p_ends_at: string | null;
      p_for_everyone: boolean;
      p_unit_ids: string[];
      p_department_ids: string[];
    };
    Returns: Json;
  };
  admin_cancel_event: {
    Args: { p_event_id: string };
    Returns: Json;
  };
  notifications_for_me: {
    Args: { p_limit?: number };
    Returns: Array<{
      id: string;
      kind: Database["public"]["Enums"]["notification_kind"];
      title: string;
      body: string;
      link: string | null;
      send_at: string;
      read_at: string | null;
    }>;
  };
  notifications_unread_count: {
    Args: Record<PropertyKey, never>;
    Returns: number;
  };
  notifications_mark_read: {
    Args: { p_id: string };
    Returns: Json;
  };
  notifications_mark_all_read: {
    Args: Record<PropertyKey, never>;
    Returns: Json;
  };
  dashboard_overview: {
    Args: Record<PropertyKey, never>;
    Returns: Json;
  };
  dashboard_sunday_trend: {
    Args: { p_count?: number };
    Returns: Array<{
      service_date: string;
      adults: number;
      teens: number;
      children: number;
      total: number;
    }>;
  };
  dashboard_attendance_by_unit: {
    Args: Record<PropertyKey, never>;
    Returns: Array<{
      unit_id: string;
      unit_name: string;
      present: number;
      members: number;
      percent: number;
    }>;
  };
  dashboard_attendance_by_department: {
    Args: Record<PropertyKey, never>;
    Returns: Array<{
      department_id: string;
      department_name: string;
      present: number;
      members: number;
      percent: number;
    }>;
  };
  dashboard_this_week: {
    Args: Record<PropertyKey, never>;
    Returns: Json;
  };
};

type EventAudience = {
  type: "unit" | "department";
  name: string;
};

type AttendancePerson = {
  member_id: string;
  full_name: string;
  unit_id: string;
  unit_name: string;
  member_status: Database["public"]["Enums"]["member_status"];
  present: boolean;
};

type PublicSchema = Database["public"];

export type FourFoldDatabase = Omit<Database, "public"> & {
  public: Omit<PublicSchema, "Functions"> & {
    Functions: Omit<
      PublicSchema["Functions"],
      keyof FunctionOverrides
    > &
      FunctionOverrides;
  };
};
