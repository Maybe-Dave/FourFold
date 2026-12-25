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
