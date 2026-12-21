export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  public: {
    Tables: {
      companies: {
        Row: {
          id: string;
          name: string;
          phone: string;
          email: string;
          website: string;
          street: string;
          city: string;
          state: string;
          postal_code: string;
          license_number: string;
          logo_url: string;
          logo_storage_path: string;
          slug: string;
          card_logo_url: string;
          card_logo_storage_path: string;
          card_header_url: string;
          card_header_storage_path: string;
          payment_venmo: string;
          payment_zelle: string;
          payment_cashapp: string;
          payment_paypal: string;
          payment_note: string;
          social_facebook: string;
          social_instagram: string;
          social_youtube: string;
          social_linkedin: string;
          social_tiktok: string;
          google_review_url: string;
          default_estimate_terms: string | null;
          default_invoice_terms: string | null;
          contract_types: Json;
          invoice_contract_types: Json;
          minimum_margin_percent: number;
          default_email_signature: string;
          email_templates: Json;
          default_monthly_sales_quota: number;
          subscription_active: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          phone?: string;
          email?: string;
          website?: string;
          street?: string;
          city?: string;
          state?: string;
          postal_code?: string;
          license_number?: string;
          logo_url?: string;
          logo_storage_path?: string;
          slug?: string;
          card_logo_url?: string;
          card_logo_storage_path?: string;
          card_header_url?: string;
          card_header_storage_path?: string;
          payment_venmo?: string;
          payment_zelle?: string;
          payment_cashapp?: string;
          payment_paypal?: string;
          payment_note?: string;
          social_facebook?: string;
          social_instagram?: string;
          social_youtube?: string;
          social_linkedin?: string;
          social_tiktok?: string;
          google_review_url?: string;
          default_estimate_terms?: string | null;
          default_invoice_terms?: string | null;
          contract_types?: Json;
          invoice_contract_types?: Json;
          minimum_margin_percent?: number;
          default_email_signature?: string;
          email_templates?: Json;
          default_monthly_sales_quota?: number;
          subscription_active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          name?: string;
          phone?: string;
          email?: string;
          website?: string;
          street?: string;
          city?: string;
          state?: string;
          postal_code?: string;
          license_number?: string;
          logo_url?: string;
          logo_storage_path?: string;
          slug?: string;
          card_logo_url?: string;
          card_logo_storage_path?: string;
          card_header_url?: string;
          card_header_storage_path?: string;
          payment_venmo?: string;
          payment_zelle?: string;
          payment_cashapp?: string;
          payment_paypal?: string;
          payment_note?: string;
          social_facebook?: string;
          social_instagram?: string;
          social_youtube?: string;
          social_linkedin?: string;
          social_tiktok?: string;
          google_review_url?: string;
          default_estimate_terms?: string | null;
          default_invoice_terms?: string | null;
          contract_types?: Json;
          invoice_contract_types?: Json;
          minimum_margin_percent?: number;
          default_email_signature?: string;
          email_templates?: Json;
          default_monthly_sales_quota?: number;
          subscription_active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      profiles: {
        Row: {
          id: string;
          company_id: string;
          full_name: string;
          title: string;
          initials: string;
          role: Database["public"]["Enums"]["seat_role"];
          staff_id: string | null;
          clerk_user_id: string | null;
          onboarding_step: string | null;
          onboarding_tasks: Json;
          created_at: string;
        };
        Insert: {
          id: string;
          company_id: string;
          full_name: string;
          title?: string;
          initials: string;
          role?: Database["public"]["Enums"]["seat_role"];
          staff_id?: string | null;
          clerk_user_id?: string | null;
          onboarding_step?: string | null;
          onboarding_tasks?: Json;
          created_at?: string;
        };
        Update: {
          id?: string;
          company_id?: string;
          full_name?: string;
          title?: string;
          initials?: string;
          role?: Database["public"]["Enums"]["seat_role"];
          staff_id?: string | null;
          clerk_user_id?: string | null;
          onboarding_step?: string | null;
          onboarding_tasks?: Json;
        };
        Relationships: [];
      };
      teams: {
        Row: {
          id: string;
          company_id: string;
          name: string;
          lead_staff_id: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          company_id: string;
          name: string;
          lead_staff_id?: string | null;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["teams"]["Insert"]>;
        Relationships: [];
      };
      team_memberships: {
        Row: {
          staff_id: string;
          team_id: string;
          company_id: string;
          created_at: string;
        };
        Insert: {
          staff_id: string;
          team_id: string;
          company_id: string;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["team_memberships"]["Insert"]>;
        Relationships: [];
      };
      google_locations: {
        Row: {
          id: string;
          company_id: string;
          name: string;
          review_url: string;
          is_default: boolean;
          created_at: string;
        };
        Insert: {
          id?: string;
          company_id: string;
          name: string;
          review_url?: string;
          is_default?: boolean;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["google_locations"]["Insert"]>;
        Relationships: [];
      };
      team_members: {
        Row: {
          id: string;
          company_id: string;
          name: string;
          title: string;
          role: Database["public"]["Enums"]["seat_role"];
          team_id: string | null;
          initials: string;
          email: string;
          phone: string;
          card_slug: string;
          card_slug_aliases: string;
          photo_url: string;
          photo_storage_path: string;
          card_header_url: string;
          card_header_storage_path: string;
          google_review_url: string;
          google_location_id: string | null;
          email_signature: string;
          monthly_sales_quota: number | null;
          locked: boolean;
          restricted: boolean;
          manage_automations: boolean;
          invite_expires_at: string | null;
          job_radius_miles: number | null;
          time_zone: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          company_id: string;
          name: string;
          title?: string;
          role?: Database["public"]["Enums"]["seat_role"];
          team_id?: string | null;
          initials?: string;
          email?: string;
          phone?: string;
          card_slug?: string;
          card_slug_aliases?: string;
          photo_url?: string;
          photo_storage_path?: string;
          card_header_url?: string;
          card_header_storage_path?: string;
          google_review_url?: string;
          google_location_id?: string | null;
          email_signature?: string;
          monthly_sales_quota?: number | null;
          locked?: boolean;
          restricted?: boolean;
          manage_automations?: boolean;
          invite_expires_at?: string | null;
          job_radius_miles?: number | null;
          time_zone?: string;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["team_members"]["Insert"]>;
        Relationships: [];
      };
      account_invites: {
        Row: {
          id: string;
          company_id: string;
          staff_id: string;
          email: string;
          token: string;
          expires_at: string;
          created_at: string;
          created_by: string | null;
          used_at: string | null;
          accepted_at: string | null;
          declined_at: string | null;
          reinvite_requested_at: string | null;
        };
        Insert: {
          id?: string;
          company_id: string;
          staff_id: string;
          email: string;
          token: string;
          expires_at: string;
          created_at?: string;
          created_by?: string | null;
          used_at?: string | null;
          accepted_at?: string | null;
          declined_at?: string | null;
          reinvite_requested_at?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["account_invites"]["Insert"]>;
        Relationships: [];
      };
      staff_notices: {
        Row: {
          id: string;
          company_id: string;
          profile_id: string;
          kind: string;
          body: string;
          href: string;
          created_at: string;
          read_at: string | null;
        };
        Insert: {
          id?: string;
          company_id: string;
          profile_id: string;
          kind: string;
          body: string;
          href?: string;
          created_at?: string;
          read_at?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["staff_notices"]["Insert"]>;
        Relationships: [];
      };
      permits: {
        Row: {
          id: string;
          company_id: string;
          job_id: string;
          number: string;
          permit_type: string;
          status: string;
          jurisdiction: string;
          needed_by: string | null;
          notes: string;
          request_details: Json;
          assignee_staff_id: string | null;
          requested_by: string | null;
          requested_by_name: string;
          permit_number: string;
          issued_on: string | null;
          expires_on: string | null;
          fee_amount: number | null;
          permit_pdf_name: string;
          permit_pdf_path: string;
          permit_pdf_url: string;
          final_document_name: string;
          final_document_path: string;
          final_document_url: string;
          attachments: Json;
          deny_reason: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          company_id: string;
          job_id: string;
          number: string;
          permit_type: string;
          status?: string;
          jurisdiction?: string;
          needed_by?: string | null;
          notes?: string;
          request_details?: Json;
          assignee_staff_id?: string | null;
          requested_by?: string | null;
          requested_by_name?: string;
          permit_number?: string;
          issued_on?: string | null;
          expires_on?: string | null;
          fee_amount?: number | null;
          permit_pdf_name?: string;
          permit_pdf_path?: string;
          permit_pdf_url?: string;
          final_document_name?: string;
          final_document_path?: string;
          final_document_url?: string;
          attachments?: Json;
          deny_reason?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["permits"]["Insert"]>;
        Relationships: [];
      };
      permit_inspections: {
        Row: {
          id: string;
          company_id: string;
          permit_id: string;
          inspected_on: string;
          inspection_type: string;
          result: string;
          notes: string;
          created_by: string | null;
          created_by_name: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          company_id: string;
          permit_id: string;
          inspected_on: string;
          inspection_type: string;
          result: string;
          notes?: string;
          created_by?: string | null;
          created_by_name?: string;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["permit_inspections"]["Insert"]>;
        Relationships: [];
      };
      permit_events: {
        Row: {
          id: string;
          company_id: string;
          permit_id: string;
          job_id: string | null;
          kind: string;
          from_status: string;
          to_status: string;
          body: string;
          actor_staff_id: string | null;
          actor_name: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          company_id: string;
          permit_id: string;
          job_id?: string | null;
          kind: string;
          from_status?: string;
          to_status?: string;
          body?: string;
          actor_staff_id?: string | null;
          actor_name?: string;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["permit_events"]["Insert"]>;
        Relationships: [];
      };
      permit_notification_settings: {
        Row: {
          company_id: string;
          request_roles: string[];
          request_staff_ids: string[];
          fee_roles: string[];
          fee_staff_ids: string[];
          updated_at: string;
        };
        Insert: {
          company_id: string;
          request_roles?: string[];
          request_staff_ids?: string[];
          fee_roles?: string[];
          fee_staff_ids?: string[];
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["permit_notification_settings"]["Insert"]>;
        Relationships: [];
      };
      permit_deliveries: {
        Row: {
          id: string;
          company_id: string;
          permit_id: string;
          staff_id: string;
          channel: string;
          kind: string;
          dedupe_key: string;
          subject: string;
          body: string;
          href: string;
          created_at: string;
          sent_at: string | null;
        };
        Insert: {
          id?: string;
          company_id: string;
          permit_id: string;
          staff_id: string;
          channel: string;
          kind: string;
          dedupe_key: string;
          subject?: string;
          body?: string;
          href?: string;
          created_at?: string;
          sent_at?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["permit_deliveries"]["Insert"]>;
        Relationships: [];
      };
      clients: {
        Row: {
          id: string;
          company_id: string;
          name: string;
          type: Database["public"]["Enums"]["client_type"];
          city: string;
          state: string;
          notes: string;
          parent_client_id: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          company_id: string;
          name: string;
          type: Database["public"]["Enums"]["client_type"];
          city: string;
          state: string;
          notes?: string;
          parent_client_id?: string | null;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["clients"]["Insert"]>;
        Relationships: [];
      };
      contacts: {
        Row: {
          id: string;
          company_id: string;
          client_id: string | null;
          name: string;
          title: string;
          email: string;
          phone: string;
          owner_staff_id: string | null;
          is_referral_partner: boolean;
          listing_watch_url: string;
          listing_watch_enabled: boolean;
          imported_at: string | null;
          external_source: string | null;
          external_id: string | null;
        };
        Insert: {
          id?: string;
          company_id: string;
          client_id?: string | null;
          name: string;
          title?: string;
          email?: string;
          phone?: string;
          owner_staff_id?: string | null;
          is_referral_partner?: boolean;
          listing_watch_url?: string;
          listing_watch_enabled?: boolean;
          imported_at?: string | null;
          external_source?: string | null;
          external_id?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["contacts"]["Insert"]>;
        Relationships: [];
      };
      opportunities: {
        Row: {
          id: string;
          company_id: string;
          name: string;
          client_id: string | null;
          primary_contact_id: string | null;
          stage: Database["public"]["Enums"]["pipeline_stage"];
          value: number;
          bid_due_at: string | null;
          pre_bid_walk_at: string | null;
          location: string;
          project_type: Database["public"]["Enums"]["project_type"];
          delivery_method: Database["public"]["Enums"]["delivery_method"];
          estimator: string;
          win_probability: number;
          next_step: string;
          lost_reason: string | null;
          owner_staff_id: string | null;
          originator_staff_id: string | null;
          assigned_to: string | null;
          created_by: string | null;
          created_at: string;
          code: string;
          lead_source: string;
          referral_contact_id: string | null;
          referral_name: string;
          street: string;
          city: string;
          state: string;
          postal_code: string;
          notes: string;
          market: string;
          imported_at: string | null;
          external_source: string | null;
          external_id: string | null;
        };
        Insert: {
          id?: string;
          company_id: string;
          name: string;
          client_id?: string | null;
          primary_contact_id?: string | null;
          stage?: Database["public"]["Enums"]["pipeline_stage"];
          value?: number;
          bid_due_at?: string | null;
          pre_bid_walk_at?: string | null;
          location?: string;
          project_type: Database["public"]["Enums"]["project_type"];
          delivery_method: Database["public"]["Enums"]["delivery_method"];
          estimator?: string;
          win_probability?: number;
          next_step?: string;
          lost_reason?: string | null;
          owner_staff_id?: string | null;
          originator_staff_id?: string | null;
          assigned_to?: string | null;
          created_by?: string | null;
          created_at?: string;
          code?: string;
          lead_source?: string;
          referral_contact_id?: string | null;
          referral_name?: string;
          street?: string;
          city?: string;
          state?: string;
          postal_code?: string;
          notes?: string;
          market?: string;
          imported_at?: string | null;
          external_source?: string | null;
          external_id?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["opportunities"]["Insert"]>;
        Relationships: [];
      };
      jobs: {
        Row: {
          id: string;
          company_id: string;
          opportunity_id: string | null;
          name: string;
          client_id: string | null;
          primary_contact_id: string | null;
          status: Database["public"]["Enums"]["job_status"];
          contract_value: number;
          start_date: string;
          substantial_completion: string | null;
          superintendent: string;
          project_manager: string;
          location: string;
          owner_staff_id: string | null;
          created_at: string;
          code: string;
          description: string;
          tags: string[];
          street: string;
          city: string;
          state: string;
          postal_code: string;
          lat: number | null;
          lng: number | null;
          geocoded_at: string | null;
          geocode_query: string;
          sales_rep: string;
          assigned: string[];
          subcontractor_ids: string[];
          related_contact_ids: string[];
          custom_fields: Json;
          project_type: Database["public"]["Enums"]["project_type"] | null;
          lead_source: string;
          market: string;
          trades: string[];
          primary_photo_id: string | null;
          projected_margin_percent: number | null;
          deleted_at: string | null;
          deleted_reason: string;
          deleted_by: string;
          imported_at: string | null;
          external_source: string | null;
          external_id: string | null;
        };
        Insert: {
          id?: string;
          company_id: string;
          opportunity_id?: string | null;
          name: string;
          client_id?: string | null;
          primary_contact_id?: string | null;
          status?: Database["public"]["Enums"]["job_status"];
          contract_value?: number;
          start_date?: string;
          substantial_completion?: string | null;
          superintendent?: string;
          project_manager?: string;
          location?: string;
          owner_staff_id?: string | null;
          code?: string;
          description?: string;
          tags?: string[];
          street?: string;
          city?: string;
          state?: string;
          postal_code?: string;
          lat?: number | null;
          lng?: number | null;
          geocoded_at?: string | null;
          geocode_query?: string;
          sales_rep?: string;
          assigned?: string[];
          subcontractor_ids?: string[];
          related_contact_ids?: string[];
          custom_fields?: Json;
          project_type?: Database["public"]["Enums"]["project_type"] | null;
          lead_source?: string;
          market?: string;
          trades?: string[];
          primary_photo_id?: string | null;
          projected_margin_percent?: number | null;
          deleted_at?: string | null;
          deleted_reason?: string;
          deleted_by?: string;
          created_at?: string;
          imported_at?: string | null;
          external_source?: string | null;
          external_id?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["jobs"]["Insert"]>;
        Relationships: [];
      };
      staff_device_locations: {
        Row: {
          id: string;
          company_id: string;
          staff_id: string;
          lat: number;
          lng: number;
          accuracy: number | null;
          heading: number | null;
          updated_at: string;
        };
        Insert: {
          id?: string;
          company_id: string;
          staff_id: string;
          lat: number;
          lng: number;
          accuracy?: number | null;
          heading?: number | null;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["staff_device_locations"]["Insert"]>;
        Relationships: [];
      };
      notification_group_members: {
        Row: {
          company_id: string;
          staff_id: string;
          group_key: string;
          created_at: string;
        };
        Insert: {
          company_id: string;
          staff_id: string;
          group_key: string;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["notification_group_members"]["Insert"]>;
        Relationships: [];
      };
      notification_preferences: {
        Row: {
          staff_id: string;
          company_id: string;
          channels: Json;
          updated_at: string;
        };
        Insert: {
          staff_id: string;
          company_id: string;
          channels?: Json;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["notification_preferences"]["Insert"]>;
        Relationships: [];
      };
      weather_notices: {
        Row: {
          id: string;
          company_id: string;
          source_id: string;
          channel: string;
          headline: string;
          body: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          company_id: string;
          source_id: string;
          channel?: string;
          headline?: string;
          body?: string;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["weather_notices"]["Insert"]>;
        Relationships: [];
      };
      weather_receipts: {
        Row: {
          notice_id: string;
          company_id: string;
          staff_id: string;
          created_at: string;
        };
        Insert: {
          notice_id: string;
          company_id: string;
          staff_id: string;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["weather_receipts"]["Insert"]>;
        Relationships: [];
      };
      hail_storms: {
        Row: {
          id: string;
          storm_date: string;
          started_at: string;
          ended_at: string;
          radar_site: string;
          storm_max_in: number;
          source: string;
          track: Json;
        };
        Insert: {
          id?: string;
          storm_date: string;
          started_at: string;
          ended_at: string;
          radar_site?: string;
          storm_max_in: number;
          source?: string;
          track: Json;
        };
        Update: Partial<Database["public"]["Tables"]["hail_storms"]["Insert"]>;
        Relationships: [];
      };
      hail_swath_bands: {
        Row: {
          id: string;
          storm_id: string;
          band_size_in: number;
          geom: Json;
        };
        Insert: {
          id?: string;
          storm_id: string;
          band_size_in: number;
          geom: Json;
        };
        Update: Partial<Database["public"]["Tables"]["hail_swath_bands"]["Insert"]>;
        Relationships: [];
      };
      hail_storm_reports: {
        Row: {
          id: string;
          storm_id: string;
          size_in: number;
          place: string;
          reported_at: string;
          lat: number;
          lng: number;
        };
        Insert: {
          id?: string;
          storm_id: string;
          size_in: number;
          place: string;
          reported_at: string;
          lat: number;
          lng: number;
        };
        Update: Partial<Database["public"]["Tables"]["hail_storm_reports"]["Insert"]>;
        Relationships: [];
      };
      activities: {
        Row: {
          id: string;
          company_id: string;
          entity_type: Database["public"]["Enums"]["entity_kind"];
          entity_id: string;
          type: Database["public"]["Enums"]["activity_type"];
          body: string;
          author: string;
          author_staff_id: string | null;
          mentioned_staff_ids: string[];
          created_at: string;
          resend_id: string;
          email_status: string;
        };
        Insert: {
          id?: string;
          company_id: string;
          entity_type: Database["public"]["Enums"]["entity_kind"];
          entity_id: string;
          type: Database["public"]["Enums"]["activity_type"];
          body: string;
          author: string;
          author_staff_id?: string | null;
          mentioned_staff_ids?: string[];
          created_at?: string;
          resend_id?: string;
          email_status?: string;
        };
        Update: Partial<Database["public"]["Tables"]["activities"]["Insert"]>;
        Relationships: [];
      };
      tasks: {
        Row: {
          id: string;
          company_id: string;
          title: string;
          due_at: string;
          completed: boolean;
          related_type: Database["public"]["Enums"]["entity_kind"] | null;
          related_id: string | null;
          assignee: string;
          assignees: string[];
          notes: string;
          reminded_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          company_id: string;
          title: string;
          due_at: string;
          completed?: boolean;
          related_type?: Database["public"]["Enums"]["entity_kind"] | null;
          related_id?: string | null;
          assignee?: string;
          assignees?: string[];
          notes?: string;
          reminded_at?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["tasks"]["Insert"]>;
        Relationships: [];
      };
      catalog_items: {
        Row: {
          id: string;
          company_id: string;
          name: string;
          description: string;
          kind: Database["public"]["Enums"]["catalog_kind"];
          unit: string;
          unit_cost: number;
          cost_code: string;
          margin_percent: number;
          price_list_id: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          company_id: string;
          name: string;
          description?: string;
          kind: Database["public"]["Enums"]["catalog_kind"];
          unit?: string;
          unit_cost?: number;
          cost_code?: string;
          margin_percent?: number;
          price_list_id?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["catalog_items"]["Insert"]>;
        Relationships: [];
      };
      price_lists: {
        Row: {
          id: string;
          company_id: string;
          name: string;
          vendor: string;
          effective_on: string;
          outdated_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          company_id: string;
          name: string;
          vendor?: string;
          effective_on: string;
          outdated_at?: string | null;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["price_lists"]["Insert"]>;
        Relationships: [];
      };
      material_orders: {
        Row: {
          id: string;
          company_id: string;
          number: string;
          job_id: string;
          estimate_id: string | null;
          vendor: string;
          notes: string;
          needed_by: string | null;
          created_by: string;
          created_at: string;
          archived_at: string | null;
          status: string;
          fulfillment: string;
          delivery_window: string;
          on_calendar: boolean;
          quick_notes: string;
          sent_at: string | null;
          confirmed_at: string | null;
          delivered_at: string | null;
          returned_at: string | null;
          branch: string;
          account_number: string;
        };
        Insert: {
          id?: string;
          company_id: string;
          /** Omit on insert — assigned by `material_orders_assign_number` trigger. */
          number?: string;
          job_id: string;
          estimate_id?: string | null;
          vendor?: string;
          notes?: string;
          needed_by?: string | null;
          created_by?: string;
          created_at?: string;
          archived_at?: string | null;
          status?: string;
          fulfillment?: string;
          delivery_window?: string;
          on_calendar?: boolean;
          quick_notes?: string;
          sent_at?: string | null;
          confirmed_at?: string | null;
          delivered_at?: string | null;
          returned_at?: string | null;
          branch?: string;
          account_number?: string;
        };
        Update: Partial<Database["public"]["Tables"]["material_orders"]["Insert"]>;
        Relationships: [];
      };
      material_order_counters: {
        Row: {
          company_id: string;
          last_value: number;
        };
        Insert: {
          company_id: string;
          last_value?: number;
        };
        Update: Partial<Database["public"]["Tables"]["material_order_counters"]["Insert"]>;
        Relationships: [];
      };
      supplier_connections: {
        Row: {
          company_id: string;
          provider: string;
          account_number: string;
          branch: string;
          username: string;
          api_key: string;
          api_key_hint: string;
          notes: string;
          linked: boolean;
          linked_at: string | null;
          linked_by: string;
          updated_at: string;
          created_at: string;
        };
        Insert: {
          company_id: string;
          provider: string;
          account_number?: string;
          branch?: string;
          username?: string;
          api_key?: string;
          api_key_hint?: string;
          notes?: string;
          linked?: boolean;
          linked_at?: string | null;
          linked_by?: string;
          updated_at?: string;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["supplier_connections"]["Insert"]>;
        Relationships: [];
      };
      material_order_lines: {
        Row: {
          id: string;
          company_id: string;
          material_order_id: string;
          catalog_item_id: string | null;
          name: string;
          quantity: number;
          unit: string;
          unit_cost: number;
          sort_order: number;
        };
        Insert: {
          id?: string;
          company_id: string;
          material_order_id: string;
          catalog_item_id?: string | null;
          name: string;
          quantity?: number;
          unit?: string;
          unit_cost?: number;
          sort_order?: number;
        };
        Update: Partial<Database["public"]["Tables"]["material_order_lines"]["Insert"]>;
        Relationships: [];
      };
      material_order_templates: {
        Row: {
          id: string;
          company_id: string;
          name: string;
          description: string;
          vendor: string;
          notes: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          company_id: string;
          name: string;
          description?: string;
          vendor?: string;
          notes?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["material_order_templates"]["Insert"]>;
        Relationships: [];
      };
      material_order_template_lines: {
        Row: {
          id: string;
          company_id: string;
          template_id: string;
          catalog_item_id: string | null;
          name: string;
          quantity: number;
          unit: string;
          unit_cost: number;
          sort_order: number;
        };
        Insert: {
          id?: string;
          company_id: string;
          template_id: string;
          catalog_item_id?: string | null;
          name: string;
          quantity?: number;
          unit?: string;
          unit_cost?: number;
          sort_order?: number;
        };
        Update: Partial<Database["public"]["Tables"]["material_order_template_lines"]["Insert"]>;
        Relationships: [];
      };
      estimates: {
        Row: {
          id: string;
          company_id: string;
          number: string;
          name: string;
          client_id: string | null;
          opportunity_id: string | null;
          job_id: string | null;
          contact_id: string | null;
          second_contact_id: string | null;
          status: Database["public"]["Enums"]["estimate_status"];
          notes: string;
          valid_until: string | null;
          sent_at: string | null;
          accepted_at: string | null;
          second_accepted_at: string | null;
          owner_signed_at: string | null;
          owner_signed_name: string;
          owner_signed_image: string;
          owner_signed_staff_id: string | null;
          owner_signed_title: string;
          created_at: string;
          tax_rate: number;
          discount_kind: string;
          discount_value: number;
          discount_description: string;
          deposit_kind: string;
          deposit_value: number;
          intro: string;
          terms: string;
          street: string;
          city: string;
          state: string;
          postal_code: string;
          share_token: string;
          second_share_token: string;
          signature_name: string;
          signature_image: string;
          second_signature_name: string;
          second_signature_image: string;
          package_mode: string;
          selected_package: string;
          margin_percent: number;
          subtotal_override: number | null;
          hide_line_prices: boolean;
          contract_type_id: string | null;
          archived_at: string | null;
          signed_contract_file_id: string | null;
        };
        Insert: {
          id?: string;
          company_id: string;
          number: string;
          name: string;
          client_id?: string | null;
          opportunity_id?: string | null;
          job_id?: string | null;
          contact_id?: string | null;
          second_contact_id?: string | null;
          status?: Database["public"]["Enums"]["estimate_status"];
          notes?: string;
          valid_until?: string | null;
          sent_at?: string | null;
          accepted_at?: string | null;
          second_accepted_at?: string | null;
          owner_signed_at?: string | null;
          owner_signed_name?: string;
          owner_signed_image?: string;
          owner_signed_staff_id?: string | null;
          owner_signed_title?: string;
          created_at?: string;
          tax_rate?: number;
          discount_kind?: string;
          discount_value?: number;
          discount_description?: string;
          deposit_kind?: string;
          deposit_value?: number;
          intro?: string;
          terms?: string;
          street?: string;
          city?: string;
          state?: string;
          postal_code?: string;
          share_token?: string;
          second_share_token?: string;
          signature_name?: string;
          signature_image?: string;
          second_signature_name?: string;
          second_signature_image?: string;
          package_mode?: string;
          selected_package?: string;
          margin_percent?: number;
          subtotal_override?: number | null;
          hide_line_prices?: boolean;
          contract_type_id?: string | null;
          archived_at?: string | null;
          signed_contract_file_id?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["estimates"]["Insert"]>;
        Relationships: [];
      };
      estimate_lines: {
        Row: {
          id: string;
          company_id: string;
          estimate_id: string;
          catalog_item_id: string | null;
          title: string;
          description: string;
          quantity: number;
          unit: string;
          unit_cost: number;
          sort_order: number;
          group_name: string;
          optional: boolean;
          selected: boolean;
          taxable: boolean;
          quantity_formula: string;
          measurement_key: string;
          coverage_amount: number;
          coverage_unit: string;
          photo_ids: string[];
          package: string;
        };
        Insert: {
          id?: string;
          company_id: string;
          estimate_id: string;
          catalog_item_id?: string | null;
          title?: string;
          description: string;
          quantity?: number;
          unit?: string;
          unit_cost?: number;
          sort_order?: number;
          group_name?: string;
          optional?: boolean;
          selected?: boolean;
          taxable?: boolean;
          quantity_formula?: string;
          measurement_key?: string;
          coverage_amount?: number;
          coverage_unit?: string;
          photo_ids?: string[];
          package?: string;
        };
        Update: Partial<Database["public"]["Tables"]["estimate_lines"]["Insert"]>;
        Relationships: [];
      };
      estimate_templates: {
        Row: {
          id: string;
          company_id: string;
          name: string;
          description: string;
          market: string;
          intro: string;
          terms: string;
          notes: string;
          tax_rate: number;
          discount_kind: string;
          discount_value: number;
          discount_description: string;
          deposit_kind: string;
          deposit_value: number;
          package_mode: string;
          selected_package: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          company_id: string;
          name: string;
          description?: string;
          market?: string;
          intro?: string;
          terms?: string;
          notes?: string;
          tax_rate?: number;
          discount_kind?: string;
          discount_value?: number;
          discount_description?: string;
          deposit_kind?: string;
          deposit_value?: number;
          package_mode?: string;
          selected_package?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["estimate_templates"]["Insert"]>;
        Relationships: [];
      };
      estimate_template_lines: {
        Row: {
          id: string;
          company_id: string;
          template_id: string;
          catalog_item_id: string | null;
          title: string;
          description: string;
          quantity: number;
          unit: string;
          unit_cost: number;
          sort_order: number;
          group_name: string;
          optional: boolean;
          selected: boolean;
          taxable: boolean;
          quantity_formula: string;
          measurement_key: string;
          coverage_amount: number;
          coverage_unit: string;
          package: string;
        };
        Insert: {
          id?: string;
          company_id: string;
          template_id: string;
          catalog_item_id?: string | null;
          title?: string;
          description?: string;
          quantity?: number;
          unit?: string;
          unit_cost?: number;
          sort_order?: number;
          group_name?: string;
          optional?: boolean;
          selected?: boolean;
          taxable?: boolean;
          quantity_formula?: string;
          measurement_key?: string;
          coverage_amount?: number;
          coverage_unit?: string;
          package?: string;
        };
        Update: Partial<Database["public"]["Tables"]["estimate_template_lines"]["Insert"]>;
        Relationships: [];
      };
      invoices: {
        Row: {
          id: string;
          company_id: string;
          number: string;
          name: string;
          client_id: string | null;
          job_id: string | null;
          estimate_id: string | null;
          status: Database["public"]["Enums"]["invoice_status"];
          issued_at: string;
          due_at: string | null;
          notes: string;
          terms: string;
          created_at: string;
          share_token: string;
          qb_status: string;
          qb_txn_id: string;
          archived_at: string | null;
          draw_kind: string;
          draw_index: number | null;
          client_request_id: string | null;
          contract_type_id: string | null;
        };
        Insert: {
          id?: string;
          company_id: string;
          number: string;
          name: string;
          client_id?: string | null;
          job_id?: string | null;
          estimate_id?: string | null;
          status?: Database["public"]["Enums"]["invoice_status"];
          issued_at?: string;
          due_at?: string | null;
          notes?: string;
          terms?: string;
          share_token?: string;
          qb_status?: string;
          qb_txn_id?: string;
          archived_at?: string | null;
          draw_kind?: string;
          draw_index?: number | null;
          client_request_id?: string | null;
          contract_type_id?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["invoices"]["Insert"]>;
        Relationships: [];
      };
      invoice_lines: {
        Row: {
          id: string;
          company_id: string;
          invoice_id: string;
          description: string;
          quantity: number;
          unit: string;
          unit_cost: number;
          sort_order: number;
        };
        Insert: {
          id?: string;
          company_id: string;
          invoice_id: string;
          description: string;
          quantity?: number;
          unit?: string;
          unit_cost?: number;
          sort_order?: number;
        };
        Update: Partial<Database["public"]["Tables"]["invoice_lines"]["Insert"]>;
        Relationships: [];
      };
      invoice_text_pay_links: {
        Row: {
          id: string;
          company_id: string;
          invoice_id: string;
          job_id: string | null;
          amount: number;
          checkout_session_id: string;
          url: string;
          expires_at: string | null;
          paid_at: string | null;
          payment_id: string | null;
          created_by: string;
          created_by_staff_id: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          company_id: string;
          invoice_id: string;
          job_id?: string | null;
          amount: number;
          checkout_session_id?: string;
          url?: string;
          expires_at?: string | null;
          paid_at?: string | null;
          payment_id?: string | null;
          created_by?: string;
          created_by_staff_id?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["invoice_text_pay_links"]["Insert"]>;
        Relationships: [];
      };
      invoice_text_pay_sends: {
        Row: {
          id: string;
          company_id: string;
          link_id: string;
          invoice_id: string;
          phone: string;
          contact_id: string | null;
          recipient_name: string;
          sent_at: string;
          sent_by: string;
          sent_by_staff_id: string | null;
          message_handle: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          company_id: string;
          link_id: string;
          invoice_id: string;
          phone: string;
          contact_id?: string | null;
          recipient_name?: string;
          sent_at?: string;
          sent_by?: string;
          sent_by_staff_id?: string | null;
          message_handle?: string;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["invoice_text_pay_sends"]["Insert"]>;
        Relationships: [];
      };
      payments: {
        Row: {
          id: string;
          company_id: string;
          invoice_id: string | null;
          job_id: string | null;
          opportunity_id: string | null;
          estimate_id: string | null;
          amount: number;
          method: string;
          paid_at: string;
          reference: string;
          receipt_url: string;
          receipt_storage_path: string | null;
          qb_status: string;
          qb_txn_id: string;
          created_by: string;
          created_at: string;
          posting_status: string;
          posted_at: string | null;
          posted_by: string;
          stripe_payment_intent_id: string;
          stripe_checkout_session_id: string;
        };
        Insert: {
          id?: string;
          company_id: string;
          invoice_id?: string | null;
          job_id?: string | null;
          opportunity_id?: string | null;
          estimate_id?: string | null;
          amount: number;
          method?: string;
          paid_at?: string;
          reference?: string;
          receipt_url?: string;
          receipt_storage_path?: string | null;
          qb_status?: string;
          qb_txn_id?: string;
          created_by?: string;
          posting_status?: string;
          posted_at?: string | null;
          posted_by?: string;
          stripe_payment_intent_id?: string;
          stripe_checkout_session_id?: string;
        };
        Update: Partial<Database["public"]["Tables"]["payments"]["Insert"]>;
        Relationships: [];
      };
      expenses: {
        Row: {
          id: string;
          company_id: string;
          number: string;
          invoice_number: string;
          job_id: string | null;
          vendor: string;
          account: string;
          amount: number;
          incurred_at: string;
          method: string;
          memo: string;
          receipt_url: string;
          receipt_storage_path: string | null;
          qb_status: string;
          qb_txn_id: string;
          qb_txn_kind: string;
          extracted_by_ai: boolean;
          created_at: string;
          created_by: string;
        };
        Insert: {
          id?: string;
          company_id: string;
          /** Omit to let assign_expense_number fill EXP-{seq}. */
          number?: string;
          invoice_number?: string;
          job_id?: string | null;
          vendor?: string;
          account?: string;
          amount?: number;
          incurred_at?: string;
          method?: string;
          memo?: string;
          receipt_url: string;
          receipt_storage_path?: string | null;
          qb_status?: string;
          qb_txn_id?: string;
          qb_txn_kind?: string;
          extracted_by_ai?: boolean;
          created_at?: string;
          created_by?: string;
        };
        Update: Partial<Database["public"]["Tables"]["expenses"]["Insert"]>;
        Relationships: [];
      };
      qb_chart_accounts: {
        Row: {
          id: string;
          company_id: string;
          account_number: string;
          name: string;
          active: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          company_id: string;
          account_number: string;
          name: string;
          active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["qb_chart_accounts"]["Insert"]>;
        Relationships: [];
      };
      expense_categories: {
        Row: {
          id: string;
          company_id: string;
          key: string;
          label: string;
          chart_account_id: string | null;
          qb_account_number: string;
          qb_account_name: string;
          section: string;
          requires_job: boolean;
          sort_order: number;
          active: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          company_id: string;
          key: string;
          label: string;
          chart_account_id?: string | null;
          qb_account_number?: string;
          qb_account_name?: string;
          section?: string;
          requires_job?: boolean;
          sort_order?: number;
          active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["expense_categories"]["Insert"]>;
        Relationships: [];
      };
      forecasted_expenses: {
        Row: {
          id: string;
          company_id: string;
          number: string;
          job_id: string | null;
          vendor: string;
          account: string;
          amount: number;
          expected_at: string;
          memo: string;
          created_at: string;
          created_by: string;
        };
        Insert: {
          id?: string;
          company_id: string;
          number: string;
          job_id?: string | null;
          vendor?: string;
          account?: string;
          amount?: number;
          expected_at?: string;
          memo?: string;
          created_at?: string;
          created_by?: string;
        };
        Update: Partial<Database["public"]["Tables"]["forecasted_expenses"]["Insert"]>;
        Relationships: [];
      };
      commission_closeouts: {
        Row: {
          id: string;
          company_id: string;
          job_id: string;
          status: string;
          submitted_by: string;
          submitted_by_name: string;
          submitted_at: string;
          accounting_note: string;
          reviewed_by: string;
          reviewed_by_name: string;
          reviewed_at: string | null;
          released_to_staff_id: string;
          released_to_name: string;
          payout_marked_by: string;
          payout_marked_by_name: string;
          payout_marked_at: string | null;
          qb_lines: Json;
          splits: Json;
          variance_ack: boolean;
          notes: string;
          expense_adjustments: Json;
          vent_photo_ids: Json;
          vent_note: string;
          vent_compliant: boolean;
          updated_at: string;
        };
        Insert: {
          id?: string;
          company_id: string;
          job_id: string;
          status?: string;
          submitted_by?: string;
          submitted_by_name?: string;
          submitted_at?: string;
          accounting_note?: string;
          reviewed_by?: string;
          reviewed_by_name?: string;
          reviewed_at?: string | null;
          released_to_staff_id?: string;
          released_to_name?: string;
          payout_marked_by?: string;
          payout_marked_by_name?: string;
          payout_marked_at?: string | null;
          qb_lines?: Json;
          splits?: Json;
          variance_ack?: boolean;
          notes?: string;
          expense_adjustments?: Json;
          vent_photo_ids?: Json;
          vent_note?: string;
          vent_compliant?: boolean;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["commission_closeouts"]["Insert"]>;
        Relationships: [];
      };
      refund_requests: {
        Row: {
          id: string;
          company_id: string;
          job_id: string;
          payment_id: string | null;
          number: string;
          amount: number;
          fee_amount: number;
          fee_covered_by_company: boolean;
          full_refund: boolean;
          reason: string;
          note: string;
          destination: string;
          destination_label: string;
          attachment_name: string;
          attachment_url: string;
          status: string;
          requested_by: string;
          requested_by_name: string;
          requested_at: string;
          decided_by: string;
          decided_by_name: string;
          decided_at: string | null;
          deny_reason: string;
          processed_at: string | null;
          refunded_at: string | null;
          refund_payment_id: string | null;
          questions: Json;
          updated_at: string;
        };
        Insert: {
          id?: string;
          company_id: string;
          job_id: string;
          payment_id?: string | null;
          number?: string;
          amount: number;
          fee_amount?: number;
          fee_covered_by_company?: boolean;
          full_refund?: boolean;
          reason?: string;
          note?: string;
          destination?: string;
          destination_label?: string;
          attachment_name?: string;
          attachment_url?: string;
          status?: string;
          requested_by?: string;
          requested_by_name?: string;
          requested_at?: string;
          decided_by?: string;
          decided_by_name?: string;
          decided_at?: string | null;
          deny_reason?: string;
          processed_at?: string | null;
          refunded_at?: string | null;
          refund_payment_id?: string | null;
          questions?: Json;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["refund_requests"]["Insert"]>;
        Relationships: [];
      };
      change_orders: {
        Row: {
          id: string;
          company_id: string;
          job_id: string;
          estimate_id: string;
          opportunity_id: string | null;
          client_id: string | null;
          number: string;
          reason: string;
          notes: string;
          status: string;
          tax_rate: number;
          base_total: number;
          share_token: string;
          sent_at: string | null;
          viewed_at: string | null;
          accepted_at: string | null;
          signature_name: string;
          signature_image: string;
          invoice_id: string | null;
          created_by: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          company_id: string;
          job_id: string;
          estimate_id: string;
          opportunity_id?: string | null;
          client_id?: string | null;
          number: string;
          reason?: string;
          notes?: string;
          status?: string;
          tax_rate?: number;
          base_total?: number;
          share_token?: string;
          sent_at?: string | null;
          viewed_at?: string | null;
          accepted_at?: string | null;
          signature_name?: string;
          signature_image?: string;
          invoice_id?: string | null;
          created_by?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["change_orders"]["Insert"]>;
        Relationships: [];
      };
      change_order_lines: {
        Row: {
          id: string;
          company_id: string;
          change_order_id: string;
          catalog_item_id: string | null;
          title: string;
          description: string;
          quantity: number;
          unit: string;
          unit_cost: number;
          taxable: boolean;
          sort_order: number;
        };
        Insert: {
          id?: string;
          company_id: string;
          change_order_id: string;
          catalog_item_id?: string | null;
          title?: string;
          description?: string;
          quantity?: number;
          unit?: string;
          unit_cost?: number;
          taxable?: boolean;
          sort_order?: number;
        };
        Update: Partial<Database["public"]["Tables"]["change_order_lines"]["Insert"]>;
        Relationships: [];
      };
      job_insurance: {
        Row: {
          id: string;
          company_id: string;
          job_id: string;
          carrier: string;
          claim_number: string;
          policy_number: string;
          date_of_loss: string | null;
          peril: string;
          status: string;
          deductible: number;
          rcv: number;
          acv: number;
          depreciation: number;
          recoverable: boolean;
          overhead_profit: number;
          mortgage_company: string;
          loan_number: string;
          adjuster_name: string;
          adjuster_email: string;
          adjuster_phone: string;
          notes: string;
          line_items: Json;
          documents: Json;
          supplements: Json;
          checks: Json;
          updated_at: string;
        };
        Insert: {
          id?: string;
          company_id: string;
          job_id: string;
          carrier?: string;
          claim_number?: string;
          policy_number?: string;
          date_of_loss?: string | null;
          peril?: string;
          status?: string;
          deductible?: number;
          rcv?: number;
          acv?: number;
          depreciation?: number;
          recoverable?: boolean;
          overhead_profit?: number;
          mortgage_company?: string;
          loan_number?: string;
          adjuster_name?: string;
          adjuster_email?: string;
          adjuster_phone?: string;
          notes?: string;
          line_items?: Json;
          documents?: Json;
          supplements?: Json;
          checks?: Json;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["job_insurance"]["Insert"]>;
        Relationships: [];
      };
      job_pay_at_close: {
        Row: {
          id: string;
          company_id: string;
          job_id: string;
          status: string;
          contract_value: number;
          deposit_amount: number;
          expected_close_date: string | null;
          listing_status: string;
          list_price: number;
          contract_price: number;
          seller_concessions: number;
          title_company: string;
          escrow_officer: string;
          escrow_email: string;
          escrow_phone: string;
          escrow_file_number: string;
          listing_agent: string;
          signer_names: string;
          property: Json | null;
          liens: Json;
          checklist: Json;
          report: Json | null;
          notes: string;
          requested_by: string | null;
          requested_by_name: string;
          requested_at: string | null;
          decided_by: string | null;
          decided_by_name: string;
          decided_at: string | null;
          decision_note: string;
          interview: Json;
          application_token: string | null;
          application_sent_at: string | null;
          application_sent_to: string;
          application_ask_only_open: boolean;
          application_submitted_at: string | null;
          application_signature_name: string;
          application_signature_image: string;
          application_authorizations: Json;
          application_uploads: Json;
          application_ip: string;
          application_user_agent: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          company_id: string;
          job_id: string;
          status?: string;
          contract_value?: number;
          deposit_amount?: number;
          expected_close_date?: string | null;
          listing_status?: string;
          list_price?: number;
          contract_price?: number;
          seller_concessions?: number;
          title_company?: string;
          escrow_officer?: string;
          escrow_email?: string;
          escrow_phone?: string;
          escrow_file_number?: string;
          listing_agent?: string;
          signer_names?: string;
          property?: Json | null;
          liens?: Json;
          checklist?: Json;
          report?: Json | null;
          notes?: string;
          requested_by?: string | null;
          requested_by_name?: string;
          requested_at?: string | null;
          decided_by?: string | null;
          decided_by_name?: string;
          decided_at?: string | null;
          decision_note?: string;
          interview?: Json;
          application_token?: string | null;
          application_sent_at?: string | null;
          application_sent_to?: string;
          application_ask_only_open?: boolean;
          application_submitted_at?: string | null;
          application_signature_name?: string;
          application_signature_image?: string;
          application_authorizations?: Json;
          application_uploads?: Json;
          application_ip?: string;
          application_user_agent?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["job_pay_at_close"]["Insert"]>;
        Relationships: [];
      };
      job_liens: {
        Row: {
          id: string;
          company_id: string;
          job_id: string;
          owner_name: string;
          property_address: string;
          state: string;
          first_furnished_date: string | null;
          last_furnished_date: string | null;
          pre_lien_notice_due_date: string | null;
          pre_lien_notice_sent_date: string | null;
          lien_filing_deadline: string | null;
          lien_filed_date: string | null;
          lien_release_date: string | null;
          status: string;
          amount_owed: number;
          county_recorder: string;
          homestead: string;
          notes: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          company_id: string;
          job_id: string;
          owner_name?: string;
          property_address?: string;
          state?: string;
          first_furnished_date?: string | null;
          last_furnished_date?: string | null;
          pre_lien_notice_due_date?: string | null;
          pre_lien_notice_sent_date?: string | null;
          lien_filing_deadline?: string | null;
          lien_filed_date?: string | null;
          lien_release_date?: string | null;
          status?: string;
          amount_owed?: number;
          county_recorder?: string;
          homestead?: string;
          notes?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["job_liens"]["Insert"]>;
        Relationships: [];
      };
      lien_waivers: {
        Row: {
          id: string;
          company_id: string;
          job_id: string;
          lien_id: string | null;
          direction: string;
          condition: string;
          scope: string;
          waiver_date: string | null;
          amount: number;
          party: string;
          storage_path: string;
          file_name: string;
          content_type: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          company_id: string;
          job_id: string;
          lien_id?: string | null;
          direction: string;
          condition: string;
          scope: string;
          waiver_date?: string | null;
          amount?: number;
          party?: string;
          storage_path?: string;
          file_name?: string;
          content_type?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["lien_waivers"]["Insert"]>;
        Relationships: [];
      };
      job_measurements: {
        Row: {
          id: string;
          company_id: string;
          job_id: string;
          source: string;
          version: number;
          status: string;
          address_key: string;
          external_id: string;
          lat: number | null;
          lng: number | null;
          imagery_date: string | null;
          imagery_quality: string;
          confidence: string;
          confidence_score: number | null;
          confidence_notes: Json;
          total_squares: number | null;
          total_area_sq_ft: number | null;
          waste_percent: number | null;
          suggested_waste_percent: number | null;
          suggested_squares: number | null;
          pitch_summary: string;
          predominant_pitch: string;
          pitch_range: string;
          facets: number | null;
          ridges_lf: number | null;
          hips_lf: number | null;
          valleys_lf: number | null;
          eaves_lf: number | null;
          rakes_lf: number | null;
          step_flashing_lf: number | null;
          drip_edge_lf: number | null;
          stories: number | null;
          layers: number | null;
          roof_type: string;
          measurements: Json;
          segments: Json;
          diagram: Json;
          image_path: string;
          image_width: number;
          image_height: number;
          adjusted: boolean;
          error: string;
          structures?: Json;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          company_id: string;
          job_id: string;
          source: string;
          version?: number;
          status?: string;
          address_key?: string;
          external_id?: string;
          lat?: number | null;
          lng?: number | null;
          imagery_date?: string | null;
          imagery_quality?: string;
          confidence?: string;
          confidence_score?: number | null;
          confidence_notes?: Json;
          total_squares?: number | null;
          total_area_sq_ft?: number | null;
          waste_percent?: number | null;
          suggested_waste_percent?: number | null;
          suggested_squares?: number | null;
          pitch_summary?: string;
          predominant_pitch?: string;
          pitch_range?: string;
          facets?: number | null;
          ridges_lf?: number | null;
          hips_lf?: number | null;
          valleys_lf?: number | null;
          eaves_lf?: number | null;
          rakes_lf?: number | null;
          step_flashing_lf?: number | null;
          drip_edge_lf?: number | null;
          stories?: number | null;
          layers?: number | null;
          roof_type?: string;
          measurements?: Json;
          segments?: Json;
          diagram?: Json;
          image_path?: string;
          image_width?: number;
          image_height?: number;
          adjusted?: boolean;
          error?: string;
          structures?: Json;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["job_measurements"]["Insert"]>;
        Relationships: [];
      };
      solar_measurement_cache: {
        Row: {
          id: string;
          company_id: string;
          address_key: string;
          coord_key: string;
          lat: number | null;
          lng: number | null;
          insights: Json;
          derived: Json;
          image_path: string;
          image_width: number;
          image_height: number;
          not_found: boolean;
          error: string;
          fetched_at: string;
        };
        Insert: {
          id?: string;
          company_id: string;
          address_key: string;
          coord_key?: string;
          lat?: number | null;
          lng?: number | null;
          insights?: Json;
          derived?: Json;
          image_path?: string;
          image_width?: number;
          image_height?: number;
          not_found?: boolean;
          error?: string;
          fetched_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["solar_measurement_cache"]["Insert"]>;
        Relationships: [];
      };
      company_measure_settings: {
        Row: {
          company_id: string;
          price_per_square: number | null;
          updated_at: string;
        };
        Insert: {
          company_id: string;
          price_per_square?: number | null;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["company_measure_settings"]["Insert"]>;
        Relationships: [];
      };
      roof_reports: {
        Row: {
          id: string;
          company_id: string;
          job_id: string;
          status: string;
          image_path: string;
          image_width: number;
          image_height: number;
          feet_per_pixel: number | null;
          waste_percent: number;
          points: Json;
          edges: Json;
          facets: Json;
          updated_at: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          company_id: string;
          job_id: string;
          status?: string;
          image_path?: string;
          image_width?: number;
          image_height?: number;
          feet_per_pixel?: number | null;
          waste_percent?: number;
          points?: Json;
          edges?: Json;
          facets?: Json;
          updated_at?: string;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["roof_reports"]["Insert"]>;
        Relationships: [];
      };
      qb_vendors: {
        Row: {
          id: string;
          company_id: string;
          list_id: string;
          name: string;
          is_active: boolean;
          synced_at: string;
          company_name: string;
          first_name: string;
          last_name: string;
          street: string;
          street2: string;
          city: string;
          state: string;
          postal_code: string;
          phone: string;
          alt_phone: string;
          fax: string;
          email: string;
          contact: string;
          account_number: string;
          vendor_type: string;
          terms: string;
          tax_id: string;
          credit_limit: string;
          balance: string;
          notes: string;
        };
        Insert: {
          id?: string;
          company_id: string;
          list_id?: string;
          name: string;
          is_active?: boolean;
          synced_at?: string;
          company_name?: string;
          first_name?: string;
          last_name?: string;
          street?: string;
          street2?: string;
          city?: string;
          state?: string;
          postal_code?: string;
          phone?: string;
          alt_phone?: string;
          fax?: string;
          email?: string;
          contact?: string;
          account_number?: string;
          vendor_type?: string;
          terms?: string;
          tax_id?: string;
          credit_limit?: string;
          balance?: string;
          notes?: string;
        };
        Update: Partial<Database["public"]["Tables"]["qb_vendors"]["Insert"]>;
        Relationships: [];
      };
      vendor_profiles: {
        Row: {
          id: string;
          company_id: string;
          name: string;
          name_key: string;
          notes: string;
          updated_by: string;
          updated_at: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          company_id: string;
          name: string;
          name_key: string;
          notes?: string;
          updated_by?: string;
          updated_at?: string;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["vendor_profiles"]["Insert"]>;
        Relationships: [];
      };
      vendor_feedback: {
        Row: {
          id: string;
          company_id: string;
          profile_id: string;
          body: string;
          created_by: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          company_id: string;
          profile_id: string;
          body: string;
          created_by?: string;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["vendor_feedback"]["Insert"]>;
        Relationships: [];
      };
      vendor_prices: {
        Row: {
          id: string;
          company_id: string;
          profile_id: string;
          name: string;
          unit: string;
          unit_cost: number;
          notes: string;
          sort_order: number;
        };
        Insert: {
          id?: string;
          company_id: string;
          profile_id: string;
          name: string;
          unit?: string;
          unit_cost?: number;
          notes?: string;
          sort_order?: number;
        };
        Update: Partial<Database["public"]["Tables"]["vendor_prices"]["Insert"]>;
        Relationships: [];
      };
      qb_review_comments: {
        Row: {
          id: string;
          company_id: string;
          kind: string;
          record_id: string;
          body: string;
          intent: string;
          author_staff_id: string;
          author_name: string;
          mentioned_staff_ids: string[];
          created_at: string;
        };
        Insert: {
          id?: string;
          company_id: string;
          kind: string;
          record_id: string;
          body: string;
          intent?: string;
          author_staff_id?: string;
          author_name?: string;
          mentioned_staff_ids?: string[];
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["qb_review_comments"]["Insert"]>;
        Relationships: [];
      };
      schedule_events: {
        Row: {
          id: string;
          company_id: string;
          title: string;
          kind: Database["public"]["Enums"]["event_kind"];
          starts_at: string;
          ends_at: string;
          location: string;
          assignee: string;
          assignee_staff_id: string | null;
          team_id: string | null;
          opportunity_id: string | null;
          job_id: string | null;
          client_id: string | null;
          notes: string;
          guest_emails: string[];
          google_event_id: string;
          google_organizer_staff_id: string | null;
          reminder_hours_before: number;
          customer_reminded_at: string | null;
          sync_to_google: boolean;
          created_at: string;
        };
        Insert: {
          id?: string;
          company_id: string;
          title: string;
          kind?: Database["public"]["Enums"]["event_kind"];
          starts_at: string;
          ends_at: string;
          location?: string;
          assignee?: string;
          assignee_staff_id?: string | null;
          team_id?: string | null;
          opportunity_id?: string | null;
          job_id?: string | null;
          client_id?: string | null;
          notes?: string;
          guest_emails?: string[];
          google_event_id?: string;
          google_organizer_staff_id?: string | null;
          reminder_hours_before?: number;
          customer_reminded_at?: string | null;
          sync_to_google?: boolean;
        };
        Update: Partial<Database["public"]["Tables"]["schedule_events"]["Insert"]>;
        Relationships: [];
      };
      timesheet_entries: {
        Row: {
          id: string;
          company_id: string;
          staff_id: string;
          job_id: string | null;
          schedule_event_id: string | null;
          clock_in_at: string;
          clock_out_at: string | null;
          notes: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          company_id: string;
          staff_id: string;
          job_id?: string | null;
          schedule_event_id?: string | null;
          clock_in_at: string;
          clock_out_at?: string | null;
          notes?: string;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["timesheet_entries"]["Insert"]>;
        Relationships: [];
      };
      job_photos: {
        Row: {
          id: string;
          company_id: string;
          job_id: string;
          caption: string;
          notes?: string;
          category: Database["public"]["Enums"]["photo_category"];
          taken_at: string;
          image_url: string;
          storage_path: string | null;
          created_at: string;
          created_by: string;
          deleted_at?: string | null;
          deleted_by?: string;
          companycam_photo_id?: string;
        };
        Insert: {
          id?: string;
          company_id: string;
          job_id: string;
          caption?: string;
          notes?: string;
          category?: Database["public"]["Enums"]["photo_category"];
          taken_at?: string;
          image_url: string;
          storage_path?: string | null;
          created_by?: string;
          deleted_at?: string | null;
          deleted_by?: string;
          companycam_photo_id?: string;
        };
        Update: Partial<Database["public"]["Tables"]["job_photos"]["Insert"]>;
        Relationships: [];
      };
      photo_checklist_templates: {
        Row: {
          id: string;
          company_id: string;
          name: string;
          description: string;
          trade: string | null;
          seed_key: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          company_id: string;
          name: string;
          description?: string;
          trade?: string | null;
          seed_key?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["photo_checklist_templates"]["Insert"]>;
        Relationships: [];
      };
      photo_checklist_template_items: {
        Row: {
          id: string;
          company_id: string;
          template_id: string;
          name: string;
          description: string;
          required: boolean;
          sort_order: number;
        };
        Insert: {
          id?: string;
          company_id: string;
          template_id: string;
          name: string;
          description?: string;
          required?: boolean;
          sort_order?: number;
        };
        Update: Partial<Database["public"]["Tables"]["photo_checklist_template_items"]["Insert"]>;
        Relationships: [];
      };
      job_photo_checklist_applications: {
        Row: {
          id: string;
          company_id: string;
          job_id: string;
          template_id: string;
          dismissed: boolean;
          created_at: string;
        };
        Insert: {
          id?: string;
          company_id: string;
          job_id: string;
          template_id: string;
          dismissed?: boolean;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["job_photo_checklist_applications"]["Insert"]>;
        Relationships: [];
      };
      job_photo_checklist_items: {
        Row: {
          id: string;
          company_id: string;
          job_id: string;
          template_id: string | null;
          template_item_id: string | null;
          name: string;
          description: string;
          required: boolean;
          sort_order: number;
          na_reason: string;
          na_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          company_id: string;
          job_id: string;
          template_id?: string | null;
          template_item_id?: string | null;
          name: string;
          description?: string;
          required?: boolean;
          sort_order?: number;
          na_reason?: string;
          na_at?: string | null;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["job_photo_checklist_items"]["Insert"]>;
        Relationships: [];
      };
      job_photo_checklist_links: {
        Row: {
          id: string;
          company_id: string;
          job_id: string;
          item_id: string;
          photo_id: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          company_id: string;
          job_id: string;
          item_id: string;
          photo_id: string;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["job_photo_checklist_links"]["Insert"]>;
        Relationships: [];
      };
      photo_audit_events: {
        Row: {
          id: string;
          company_id: string;
          job_id: string | null;
          photo_id: string;
          action: string;
          actor: string;
          actor_staff_id: string | null;
          caption: string;
          category: string;
          image_url: string;
          storage_path: string;
          detail: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          company_id: string;
          job_id?: string | null;
          photo_id: string;
          action: string;
          actor?: string;
          actor_staff_id?: string | null;
          caption?: string;
          category?: string;
          image_url?: string;
          storage_path?: string;
          detail?: string;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["photo_audit_events"]["Insert"]>;
        Relationships: [];
      };
      company_audit_events: {
        Row: {
          id: string;
          company_id: string;
          entity_type: string;
          entity_id: string;
          action: string;
          actor: string;
          actor_staff_id: string | null;
          summary: string;
          before_state: Json;
          after_state: Json;
          changed_fields: string[];
          related_job_id: string | null;
          related_opportunity_id: string | null;
          reverted_at: string | null;
          reverted_by: string;
          revert_of_event_id: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          company_id: string;
          entity_type: string;
          entity_id: string;
          action: string;
          actor?: string;
          actor_staff_id?: string | null;
          summary?: string;
          before_state?: Json;
          after_state?: Json;
          changed_fields?: string[];
          related_job_id?: string | null;
          related_opportunity_id?: string | null;
          reverted_at?: string | null;
          reverted_by?: string;
          revert_of_event_id?: string | null;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["company_audit_events"]["Insert"]>;
        Relationships: [];
      };
      job_files: {
        Row: {
          id: string;
          company_id: string;
          job_id: string | null;
          opportunity_id?: string | null;
          name: string;
          mime_type?: string;
          content_type?: string;
          category?: string;
          size_bytes: number;
          storage_path: string;
          url: string;
          created_by?: string;
          uploaded_by?: string | null;
          created_at: string;
          share_token?: string | null;
          share_token_created_at?: string | null;
        };
        Insert: {
          id?: string;
          company_id: string;
          job_id?: string | null;
          opportunity_id?: string | null;
          name: string;
          mime_type?: string;
          content_type?: string;
          category?: string;
          size_bytes?: number;
          storage_path: string;
          url: string;
          created_by?: string;
          uploaded_by?: string | null;
          created_at?: string;
          share_token?: string | null;
          share_token_created_at?: string | null;
        };
        Update: {
          id?: string;
          company_id?: string;
          job_id?: string | null;
          opportunity_id?: string | null;
          name?: string;
          mime_type?: string;
          content_type?: string;
          category?: string;
          size_bytes?: number;
          storage_path?: string;
          url?: string;
          created_by?: string;
          uploaded_by?: string | null;
          created_at?: string;
          share_token?: string | null;
          share_token_created_at?: string | null;
        };
        Relationships: [];
      };
      estimate_files: {
        Row: {
          id: string;
          company_id: string;
          estimate_id: string;
          name: string;
          mime_type: string;
          size_bytes: number;
          storage_path: string;
          url: string;
          created_by: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          company_id: string;
          estimate_id: string;
          name: string;
          mime_type?: string;
          size_bytes?: number;
          storage_path: string;
          url: string;
          created_by?: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          company_id?: string;
          estimate_id?: string;
          name?: string;
          mime_type?: string;
          size_bytes?: number;
          storage_path?: string;
          url?: string;
          created_by?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      invoice_files: {
        Row: {
          id: string;
          company_id: string;
          invoice_id: string;
          name: string;
          mime_type: string;
          size_bytes: number;
          storage_path: string;
          url: string;
          created_by: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          company_id: string;
          invoice_id: string;
          name: string;
          mime_type?: string;
          size_bytes?: number;
          storage_path: string;
          url: string;
          created_by?: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          company_id?: string;
          invoice_id?: string;
          name?: string;
          mime_type?: string;
          size_bytes?: number;
          storage_path?: string;
          url?: string;
          created_by?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      company_files: {
        Row: {
          id: string;
          company_id: string;
          name: string;
          category: string;
          content_type: string;
          size_bytes: number;
          storage_path: string;
          url: string;
          notes: string;
          uploaded_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          company_id: string;
          name: string;
          category?: string;
          content_type?: string;
          size_bytes?: number;
          storage_path: string;
          url: string;
          notes?: string;
          uploaded_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          company_id?: string;
          name?: string;
          category?: string;
          content_type?: string;
          size_bytes?: number;
          storage_path?: string;
          url?: string;
          notes?: string;
          uploaded_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      eagleview_connections: {
        Row: {
          company_id: string;
          client_id: string;
          client_secret: string;
          sandbox: boolean;
          default_product: string;
          webhook_token: string;
          linked: boolean;
          linked_at: string | null;
          access_token: string;
          token_expires_at: string | null;
          updated_at: string;
          created_at: string;
        };
        Insert: {
          company_id: string;
          client_id?: string;
          client_secret?: string;
          sandbox?: boolean;
          default_product?: string;
          webhook_token?: string;
          linked?: boolean;
          linked_at?: string | null;
          access_token?: string;
          token_expires_at?: string | null;
          updated_at?: string;
          created_at?: string;
        };
        Update: {
          company_id?: string;
          client_id?: string;
          client_secret?: string;
          sandbox?: boolean;
          default_product?: string;
          webhook_token?: string;
          linked?: boolean;
          linked_at?: string | null;
          access_token?: string;
          token_expires_at?: string | null;
          updated_at?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      company_stripe_accounts: {
        Row: {
          company_id: string;
          secret_key: string;
          webhook_secret: string;
          webhook_token: string;
          connected_at: string | null;
          revoke_at: string | null;
          revoke_requested_at: string | null;
          revoke_requested_by: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          company_id: string;
          secret_key?: string;
          webhook_secret?: string;
          webhook_token?: string;
          connected_at?: string | null;
          revoke_at?: string | null;
          revoke_requested_at?: string | null;
          revoke_requested_by?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["company_stripe_accounts"]["Insert"]>;
        Relationships: [];
      };
      cassio_lines: {
        Row: {
          staff_id: string;
          company_id: string;
          line_id: string;
          line_number: string;
          group_id: string;
          your_number: string;
          active: boolean;
          managed_by: string;
          profile_name: string;
          token_hint: string;
          credits_left: number | null;
          crm_updates: boolean;
          group_messages: boolean;
          book_ready: boolean;
          seed_chat_id: string;
          seed_verify_code: string;
          seed_verified_at: string | null;
          linked_at: string | null;
          updated_at: string;
        };
        Insert: {
          staff_id: string;
          company_id: string;
          line_id?: string;
          line_number?: string;
          group_id?: string;
          your_number?: string;
          active?: boolean;
          managed_by?: string;
          profile_name?: string;
          token_hint?: string;
          credits_left?: number | null;
          crm_updates?: boolean;
          group_messages?: boolean;
          book_ready?: boolean;
          seed_chat_id?: string;
          seed_verify_code?: string;
          seed_verified_at?: string | null;
          linked_at?: string | null;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["cassio_lines"]["Insert"]>;
        Relationships: [];
      };
      cassio_line_secrets: {
        Row: {
          staff_id: string;
          api_token: string;
          mcp_token: string;
        };
        Insert: {
          staff_id: string;
          api_token?: string;
          mcp_token?: string;
        };
        Update: Partial<Database["public"]["Tables"]["cassio_line_secrets"]["Insert"]>;
        Relationships: [];
      };
      photon_connections: {
        Row: {
          company_id: string;
          project_id: string;
          project_secret: string;
          project_name: string;
          secret_hint: string;
          linked: boolean;
          linked_at: string | null;
          linked_by: string;
          webhook_token: string;
          line_phone: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          company_id: string;
          project_id?: string;
          project_secret?: string;
          project_name?: string;
          secret_hint?: string;
          linked?: boolean;
          linked_at?: string | null;
          linked_by?: string;
          webhook_token?: string;
          line_phone?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["photon_connections"]["Insert"]>;
        Relationships: [];
      };
      companycam_connections: {
        Row: {
          company_id: string;
          access_token: string;
          token_hint: string;
          companycam_company_id: string;
          companycam_company_name: string;
          webhook_id: string;
          webhook_token: string;
          linked: boolean;
          linked_at: string | null;
          linked_by: string;
          updated_at: string;
          created_at: string;
        };
        Insert: {
          company_id: string;
          access_token?: string;
          token_hint?: string;
          companycam_company_id?: string;
          companycam_company_name?: string;
          webhook_id?: string;
          webhook_token?: string;
          linked?: boolean;
          linked_at?: string | null;
          linked_by?: string;
          updated_at?: string;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["companycam_connections"]["Insert"]>;
        Relationships: [];
      };
      companycam_job_links: {
        Row: {
          id: string;
          company_id: string;
          job_id: string;
          companycam_project_id: string;
          project_name: string;
          project_url: string;
          address_line: string;
          last_synced_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          company_id: string;
          job_id: string;
          companycam_project_id: string;
          project_name?: string;
          project_url?: string;
          address_line?: string;
          last_synced_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["companycam_job_links"]["Insert"]>;
        Relationships: [];
      };
      eagleview_orders: {
        Row: {
          id: string;
          company_id: string;
          job_id: string;
          estimate_id: string | null;
          reference_id: string;
          eagleview_order_id: string;
          eagleview_report_id: string;
          product: string;
          status: string;
          status_detail: string;
          address_line: string;
          city: string;
          state: string;
          postal_code: string;
          claim_number: string;
          total_squares: number | null;
          waste_percent: number | null;
          pitch_summary: string;
          measurements: Json;
          report_file_id: string | null;
          report_url: string;
          applied_estimate_id: string | null;
          applied_at: string | null;
          mocked: boolean;
          ordered_by: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          company_id: string;
          job_id: string;
          estimate_id?: string | null;
          reference_id?: string;
          eagleview_order_id?: string;
          eagleview_report_id?: string;
          product?: string;
          status?: string;
          status_detail?: string;
          address_line?: string;
          city?: string;
          state?: string;
          postal_code?: string;
          claim_number?: string;
          total_squares?: number | null;
          waste_percent?: number | null;
          pitch_summary?: string;
          measurements?: Json;
          report_file_id?: string | null;
          report_url?: string;
          applied_estimate_id?: string | null;
          applied_at?: string | null;
          mocked?: boolean;
          ordered_by?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          company_id?: string;
          job_id?: string;
          estimate_id?: string | null;
          reference_id?: string;
          eagleview_order_id?: string;
          eagleview_report_id?: string;
          product?: string;
          status?: string;
          status_detail?: string;
          address_line?: string;
          city?: string;
          state?: string;
          postal_code?: string;
          claim_number?: string;
          total_squares?: number | null;
          waste_percent?: number | null;
          pitch_summary?: string;
          measurements?: Json;
          report_file_id?: string | null;
          report_url?: string;
          applied_estimate_id?: string | null;
          applied_at?: string | null;
          mocked?: boolean;
          ordered_by?: string;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      photo_reports: {
        Row: {
          id: string;
          company_id: string;
          job_id: string;
          title: string;
          pages: Json;
          template: string;
          share_token: string;
          created_by: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          company_id: string;
          job_id: string;
          title?: string;
          pages?: Json;
          template?: string;
          share_token?: string;
          created_by?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["photo_reports"]["Insert"]>;
        Relationships: [];
      };
      calendar_accounts: {
        Row: {
          id: string;
          company_id: string;
          staff_id: string;
          google_email: string;
          google_calendar_id: string;
          linked: boolean;
          linked_at: string | null;
          share_with_team: boolean;
          source: "demo" | "google";
          created_at: string;
        };
        Insert: {
          id?: string;
          company_id: string;
          staff_id: string;
          google_email?: string;
          google_calendar_id?: string;
          linked?: boolean;
          linked_at?: string | null;
          share_with_team?: boolean;
          source?: "demo" | "google";
        };
        Update: Partial<Database["public"]["Tables"]["calendar_accounts"]["Insert"]>;
        Relationships: [];
      };
      calendar_shares: {
        Row: {
          id: string;
          company_id: string;
          owner_staff_id: string;
          viewer_staff_id: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          company_id: string;
          owner_staff_id: string;
          viewer_staff_id: string;
        };
        Update: Partial<Database["public"]["Tables"]["calendar_shares"]["Insert"]>;
        Relationships: [];
      };
      calendar_tokens: {
        Row: {
          account_id: string;
          refresh_token: string | null;
          access_token: string | null;
          token_expires_at: string | null;
        };
        Insert: {
          account_id: string;
          refresh_token?: string | null;
          access_token?: string | null;
          token_expires_at?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["calendar_tokens"]["Insert"]>;
        Relationships: [];
      };
      training_progress: {
        Row: {
          company_id: string;
          staff_id: string;
          read: Json;
          badges: Json;
          attempts: Json;
          updated_at: string;
        };
        Insert: {
          company_id: string;
          staff_id: string;
          read?: Json;
          badges?: Json;
          attempts?: Json;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["training_progress"]["Insert"]>;
        Relationships: [];
      };
      training_bulletins: {
        Row: {
          id: string;
          company_id: string;
          title: string;
          body: string;
          author: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          company_id: string;
          title: string;
          body?: string;
          author?: string;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["training_bulletins"]["Insert"]>;
        Relationships: [];
      };
      dropbox_accounts: {
        Row: {
          id: string;
          company_id: string;
          staff_id: string;
          dropbox_account_id: string;
          dropbox_email: string;
          display_name: string;
          linked: boolean;
          linked_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          company_id: string;
          staff_id: string;
          dropbox_account_id?: string;
          dropbox_email?: string;
          display_name?: string;
          linked?: boolean;
          linked_at?: string | null;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["dropbox_accounts"]["Insert"]>;
        Relationships: [];
      };
      dropbox_tokens: {
        Row: {
          account_id: string;
          refresh_token: string;
          access_token: string;
          token_expires_at: string | null;
        };
        Insert: {
          account_id: string;
          refresh_token?: string;
          access_token?: string;
          token_expires_at?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["dropbox_tokens"]["Insert"]>;
        Relationships: [];
      };
      dropbox_events: {
        Row: {
          id: string;
          company_id: string;
          staff_id: string | null;
          actor_name: string;
          dropbox_email: string;
          dropbox_account_id: string;
          job_id: string | null;
          action: string;
          folder_id: string;
          folder_path: string;
          file_id: string;
          file_name: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          company_id: string;
          staff_id?: string | null;
          actor_name?: string;
          dropbox_email?: string;
          dropbox_account_id?: string;
          job_id?: string | null;
          action: string;
          folder_id?: string;
          folder_path?: string;
          file_id?: string;
          file_name?: string;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["dropbox_events"]["Insert"]>;
        Relationships: [];
      };
      job_dropbox_folders: {
        Row: {
          id: string;
          company_id: string;
          job_id: string;
          folder_id: string;
          folder_path: string;
          folder_name: string;
          linked_by: string | null;
          linked_by_email: string;
          linked_at: string;
        };
        Insert: {
          id?: string;
          company_id: string;
          job_id: string;
          folder_id: string;
          folder_path?: string;
          folder_name?: string;
          linked_by?: string | null;
          linked_by_email?: string;
          linked_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["job_dropbox_folders"]["Insert"]>;
        Relationships: [];
      };
      gmail_accounts: {
        Row: {
          id: string;
          company_id: string;
          staff_id: string;
          google_email: string;
          linked: boolean;
          linked_at: string | null;
          source: "demo" | "google";
          created_at: string;
        };
        Insert: {
          id?: string;
          company_id: string;
          staff_id: string;
          google_email?: string;
          linked?: boolean;
          linked_at?: string | null;
          source?: "demo" | "google";
        };
        Update: Partial<Database["public"]["Tables"]["gmail_accounts"]["Insert"]>;
        Relationships: [];
      };
      gmail_tokens: {
        Row: {
          account_id: string;
          refresh_token: string | null;
          access_token: string | null;
          token_expires_at: string | null;
        };
        Insert: {
          account_id: string;
          refresh_token?: string | null;
          access_token?: string | null;
          token_expires_at?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["gmail_tokens"]["Insert"]>;
        Relationships: [];
      };
      gmail_messages: {
        Row: {
          id: string;
          company_id: string;
          account_id: string;
          gmail_id: string;
          thread_id: string;
          from_name: string;
          from_email: string;
          to_email: string;
          cc_email: string;
          subject: string;
          snippet: string;
          body_text: string;
          received_at: string;
          direction: string;
          job_id: string | null;
          contact_id: string | null;
          related_contact_ids: string[];
          created_at: string;
        };
        Insert: {
          id?: string;
          company_id: string;
          account_id: string;
          gmail_id?: string;
          thread_id?: string;
          from_name?: string;
          from_email?: string;
          to_email?: string;
          cc_email?: string;
          subject?: string;
          snippet?: string;
          body_text?: string;
          received_at?: string;
          direction?: string;
          job_id?: string | null;
          contact_id?: string | null;
          related_contact_ids?: string[];
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["gmail_messages"]["Insert"]>;
        Relationships: [];
      };
      messages: {
        Row: {
          id: string;
          company_id: string;
          contact_id: string | null;
          job_id: string | null;
          opportunity_id: string | null;
          direction: string;
          phone: string;
          body: string;
          handle: string;
          status: string;
          media_url: string;
          from_number: string | null;
          to_number: string | null;
          imessage_kind: string;
          imessage_detail: string;
          created_at: string;
          created_by: string;
        };
        Insert: {
          id?: string;
          company_id: string;
          contact_id?: string | null;
          job_id?: string | null;
          opportunity_id?: string | null;
          direction?: string;
          phone?: string;
          from_number?: string | null;
          to_number?: string | null;
          body?: string;
          handle?: string;
          status?: string;
          media_url?: string;
          imessage_kind?: string;
          imessage_detail?: string;
          created_at?: string;
          created_by?: string;
        };
        Update: Partial<Database["public"]["Tables"]["messages"]["Insert"]>;
        Relationships: [];
      };
      message_thread_members: {
        Row: {
          id: string;
          company_id: string;
          thread_key: string;
          profile_id: string;
          added_by: string;
        };
        Insert: {
          id?: string;
          company_id: string;
          thread_key: string;
          profile_id: string;
          added_by?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["message_thread_members"]["Insert"]>;
        Relationships: [];
      };
      message_thread_opens: {
        Row: {
          id: string;
          company_id: string;
          profile_id: string;
          thread_key: string;
          opened_at: string;
        };
        Insert: {
          id?: string;
          company_id: string;
          profile_id: string;
          thread_key: string;
          opened_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["message_thread_opens"]["Insert"]>;
        Relationships: [];
      };
      returning_client_leads: {
        Row: {
          id: string;
          company_id: string;
          opportunity_id: string;
          job_id: string | null;
          contact_id: string | null;
          previous_job_id: string | null;
          previous_staff_id: string | null;
          previous_staff_name: string;
          previous_job_code: string;
          completed_at: string | null;
          opened_by_staff_id: string | null;
          opened_by_name: string;
          status: string;
          decided_by_staff_id: string | null;
          decided_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          company_id: string;
          opportunity_id: string;
          job_id?: string | null;
          contact_id?: string | null;
          previous_job_id?: string | null;
          previous_staff_id?: string | null;
          previous_staff_name?: string;
          previous_job_code?: string;
          completed_at?: string | null;
          opened_by_staff_id?: string | null;
          opened_by_name?: string;
          status?: string;
          decided_by_staff_id?: string | null;
          decided_at?: string | null;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["returning_client_leads"]["Insert"]>;
        Relationships: [];
      };
      automations: {
        Row: {
          id: string;
          company_id: string;
          name: string;
          description: string;
          trigger_kind: string;
          trigger_config: Json;
          conditions: Json;
          actions: Json;
          requires_confirmation: boolean;
          once_per_job: boolean;
          enabled: boolean;
          created_by_staff_id: string | null;
          last_fired_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          company_id: string;
          name?: string;
          description?: string;
          trigger_kind: string;
          trigger_config?: Json;
          conditions?: Json;
          actions?: Json;
          requires_confirmation?: boolean;
          once_per_job?: boolean;
          enabled?: boolean;
          created_by_staff_id?: string | null;
          last_fired_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["automations"]["Insert"]>;
        Relationships: [];
      };
      automation_runs: {
        Row: {
          id: string;
          company_id: string;
          automation_id: string;
          job_id: string | null;
          invoice_id: string | null;
          estimate_id: string | null;
          event_id: string | null;
          status: string;
          scheduled_for: string | null;
          rendered_preview: string;
          delivery_status: string;
          error_text: string;
          confirmed_by_staff_id: string | null;
          confirmed_by_name: string;
          decided_at: string | null;
          dry_run: boolean;
          workflow_cursor: Json | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          company_id: string;
          automation_id: string;
          job_id?: string | null;
          invoice_id?: string | null;
          estimate_id?: string | null;
          event_id?: string | null;
          status?: string;
          scheduled_for?: string | null;
          rendered_preview?: string;
          delivery_status?: string;
          error_text?: string;
          confirmed_by_staff_id?: string | null;
          confirmed_by_name?: string;
          decided_at?: string | null;
          dry_run?: boolean;
          workflow_cursor?: Json | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["automation_runs"]["Insert"]>;
        Relationships: [];
      };
      automation_templates: {
        Row: {
          id: string;
          slug: string;
          name: string;
          description: string;
          trigger_kind: string;
          trigger_config: Json;
          conditions: Json;
          actions: Json;
          requires_confirmation: boolean;
          once_per_job: boolean;
          sort_order: number;
        };
        Insert: {
          id?: string;
          slug: string;
          name: string;
          description?: string;
          trigger_kind: string;
          trigger_config?: Json;
          conditions?: Json;
          actions?: Json;
          requires_confirmation?: boolean;
          once_per_job?: boolean;
          sort_order?: number;
        };
        Update: Partial<Database["public"]["Tables"]["automation_templates"]["Insert"]>;
        Relationships: [];
      };
      estimate_signature_events: {
        Row: {
          id: string;
          company_id: string;
          estimate_id: string;
          kind: string;
          signer_role: string;
          contact_id: string | null;
          signer_name: string;
          token_suffix: string;
          token_sha256: string;
          ip_address: string;
          forwarded_for: string;
          user_agent: string;
          accept_language: string;
          time_zone: string;
          delivery_channel: string;
          delivery_to: string;
          consent_text: string;
          consent_version: string;
          document_sha256: string;
          document_snapshot: Json;
          captured_in_office: boolean;
          staff_id: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          company_id: string;
          estimate_id: string;
          kind: string;
          signer_role?: string;
          contact_id?: string | null;
          signer_name?: string;
          token_suffix?: string;
          token_sha256?: string;
          ip_address?: string;
          forwarded_for?: string;
          user_agent?: string;
          accept_language?: string;
          time_zone?: string;
          delivery_channel?: string;
          delivery_to?: string;
          consent_text?: string;
          consent_version?: string;
          document_sha256?: string;
          document_snapshot?: Json;
          captured_in_office?: boolean;
          staff_id?: string | null;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["estimate_signature_events"]["Insert"]>;
        Relationships: [];
      };
      qbo_connections: {
        Row: {
          company_id: string;
          realm_id: string;
          company_name: string;
          sandbox: boolean;
          linked: boolean;
          linked_at: string | null;
          preferred: boolean;
          default_item_name: string;
          default_income_account: string;
          default_expense_account: string;
          last_sync_at: string | null;
          last_error: string;
          updated_at: string;
          created_at: string;
        };
        Insert: {
          company_id: string;
          realm_id?: string;
          company_name?: string;
          sandbox?: boolean;
          linked?: boolean;
          linked_at?: string | null;
          preferred?: boolean;
          default_item_name?: string;
          default_income_account?: string;
          default_expense_account?: string;
          last_sync_at?: string | null;
          last_error?: string;
          updated_at?: string;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["qbo_connections"]["Insert"]>;
        Relationships: [];
      };
      qbo_tokens: {
        Row: {
          company_id: string;
          refresh_token: string;
          access_token: string;
          token_expires_at: string | null;
          refresh_token_expires_at: string | null;
          updated_at: string;
        };
        Insert: {
          company_id: string;
          refresh_token?: string;
          access_token?: string;
          token_expires_at?: string | null;
          refresh_token_expires_at?: string | null;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["qbo_tokens"]["Insert"]>;
        Relationships: [];
      };
      qbo_entity_maps: {
        Row: {
          id: string;
          company_id: string;
          kind: string;
          local_id: string;
          qbo_id: string;
          qbo_sync_token: string;
          display_name: string;
          updated_at: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          company_id: string;
          kind: string;
          local_id?: string;
          qbo_id?: string;
          qbo_sync_token?: string;
          display_name?: string;
          updated_at?: string;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["qbo_entity_maps"]["Insert"]>;
        Relationships: [];
      };
      qbwc_connectors: {
        Row: {
          company_id: string;
          username: string;
          password_hash: string;
          owner_id: string;
          file_id: string;
          default_item_name: string;
          bank_account_name: string;
          cc_account_name: string;
          enabled: boolean;
          last_connected_at: string | null;
          last_error: string;
          vendor_sync_requested: boolean;
          vendors_synced_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          company_id: string;
          username: string;
          password_hash: string;
          owner_id?: string;
          file_id?: string;
          default_item_name?: string;
          bank_account_name?: string;
          cc_account_name?: string;
          enabled?: boolean;
          last_connected_at?: string | null;
          last_error?: string;
          vendor_sync_requested?: boolean;
          vendors_synced_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["qbwc_connectors"]["Insert"]>;
        Relationships: [];
      };
      qbwc_sessions: {
        Row: {
          ticket: string;
          company_id: string;
          invoice_id: string | null;
          expense_id: string | null;
          payment_id: string | null;
          step: string;
          last_error: string;
          resolved_customer: string;
          resolved_customer_list_id: string;
          resolved_job_list_id: string;
          vendor_sync: boolean;
          vendor_iterator_id: string;
          vendor_sync_started_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          ticket?: string;
          company_id: string;
          invoice_id?: string | null;
          expense_id?: string | null;
          payment_id?: string | null;
          step?: string;
          last_error?: string;
          resolved_customer?: string;
          resolved_customer_list_id?: string;
          resolved_job_list_id?: string;
          vendor_sync?: boolean;
          vendor_iterator_id?: string;
          vendor_sync_started_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["qbwc_sessions"]["Insert"]>;
        Relationships: [];
      };
      portal_invites: {
        Row: {
          id: string;
          company_id: string;
          contact_id: string;
          job_id: string | null;
          token: string;
          expires_at: string;
          created_by: string | null;
          created_at: string;
          last_opened_at: string | null;
          revoked_at: string | null;
        };
        Insert: {
          id?: string;
          company_id: string;
          contact_id: string;
          job_id?: string | null;
          token: string;
          expires_at: string;
          created_by?: string | null;
          created_at?: string;
          last_opened_at?: string | null;
          revoked_at?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["portal_invites"]["Insert"]>;
        Relationships: [];
      };
      realtor_portal_invites: {
        Row: {
          id: string;
          company_id: string;
          contact_id: string;
          token: string;
          expires_at: string;
          created_by: string | null;
          created_at: string;
          last_opened_at: string | null;
          revoked_at: string | null;
        };
        Insert: {
          id?: string;
          company_id: string;
          contact_id: string;
          token: string;
          expires_at: string;
          created_by?: string | null;
          created_at?: string;
          last_opened_at?: string | null;
          revoked_at?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["realtor_portal_invites"]["Insert"]>;
        Relationships: [];
      };
      realtor_listings: {
        Row: {
          id: string;
          company_id: string;
          contact_id: string;
          external_key: string;
          title: string;
          address: string;
          city: string;
          state: string;
          postal_code: string;
          price: number | null;
          status: string;
          beds: number | null;
          baths: number | null;
          sqft: number | null;
          listed_at: string | null;
          source: string;
          source_url: string;
          summary: string;
          first_seen_at: string;
          last_seen_at: string;
          notified_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          company_id: string;
          contact_id: string;
          external_key?: string;
          title?: string;
          address?: string;
          city?: string;
          state?: string;
          postal_code?: string;
          price?: number | null;
          status?: string;
          beds?: number | null;
          baths?: number | null;
          sqft?: number | null;
          listed_at?: string | null;
          source?: string;
          source_url?: string;
          summary?: string;
          first_seen_at?: string;
          last_seen_at?: string;
          notified_at?: string | null;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["realtor_listings"]["Insert"]>;
        Relationships: [];
      };
      realtor_listing_browse_runs: {
        Row: {
          id: string;
          company_id: string;
          contact_id: string;
          started_at: string;
          finished_at: string | null;
          status: string;
          listings_found: number;
          new_listings: number;
          error: string;
          source_url: string;
        };
        Insert: {
          id?: string;
          company_id: string;
          contact_id: string;
          started_at?: string;
          finished_at?: string | null;
          status?: string;
          listings_found?: number;
          new_listings?: number;
          error?: string;
          source_url?: string;
        };
        Update: Partial<Database["public"]["Tables"]["realtor_listing_browse_runs"]["Insert"]>;
        Relationships: [];
      };
      portal_referrals: {
        Row: {
          id: string;
          company_id: string;
          portal_invite_id: string | null;
          contact_id: string;
          job_id: string | null;
          referred_name: string;
          referred_phone: string;
          referred_email: string;
          notes: string;
          status: string;
          points_awarded: number;
          created_at: string;
        };
        Insert: {
          id?: string;
          company_id: string;
          portal_invite_id?: string | null;
          contact_id: string;
          job_id?: string | null;
          referred_name?: string;
          referred_phone?: string;
          referred_email?: string;
          notes?: string;
          status?: string;
          points_awarded?: number;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["portal_referrals"]["Insert"]>;
        Relationships: [];
      };
      marketing_materials: {
        Row: {
          id: string;
          company_id: string;
          template_id: string;
          kind: string;
          name: string;
          status: string;
          headline: string;
          subhead: string;
          body: string;
          cta: string;
          badge: string;
          accent: string;
          job_id: string | null;
          contact_id: string | null;
          partner_contact_id: string | null;
          photo_urls: Json;
          share_token: string;
          created_by_staff_id: string | null;
          created_by_name: string;
          vanity_slug: string;
          views: number;
          downloads: number;
          shares: number;
          ctas: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          company_id: string;
          template_id: string;
          kind: string;
          name?: string;
          status?: string;
          headline?: string;
          subhead?: string;
          body?: string;
          cta?: string;
          badge?: string;
          accent?: string;
          job_id?: string | null;
          contact_id?: string | null;
          partner_contact_id?: string | null;
          photo_urls?: Json;
          share_token: string;
          created_by_staff_id?: string | null;
          created_by_name?: string;
          vanity_slug?: string;
          views?: number;
          downloads?: number;
          shares?: number;
          ctas?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["marketing_materials"]["Insert"]>;
        Relationships: [];
      };
      marketing_events: {
        Row: {
          id: string;
          company_id: string | null;
          material_id: string;
          kind: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          company_id?: string | null;
          material_id: string;
          kind: string;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["marketing_events"]["Insert"]>;
        Relationships: [];
      };
      marketing_campaigns: {
        Row: {
          id: string;
          company_id: string;
          name: string;
          kind: string;
          summary: string;
          neighborhood: string;
          radius_miles: number;
          storm_name: string;
          status: string;
          material_ids: Json;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          company_id: string;
          name: string;
          kind?: string;
          summary?: string;
          neighborhood?: string;
          radius_miles?: number;
          storm_name?: string;
          status?: string;
          material_ids?: Json;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["marketing_campaigns"]["Insert"]>;
        Relationships: [];
      };
      marketing_assets: {
        Row: {
          id: string;
          company_id: string;
          name: string;
          source: string;
          url: string;
          notes: string;
          job_id: string | null;
          company_file_id: string | null;
          approved: boolean;
          created_at: string;
        };
        Insert: {
          id: string;
          company_id: string;
          name: string;
          source: string;
          url: string;
          notes?: string;
          job_id?: string | null;
          company_file_id?: string | null;
          approved?: boolean;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["marketing_assets"]["Insert"]>;
        Relationships: [];
      };
      email_campaigns: {
        Row: {
          id: string;
          company_id: string;
          name: string;
          audience_kind: string;
          audience_city: string;
          audience_zip: string;
          include_punch: boolean;
          subject: string;
          body_text: string;
          status: string;
          created_by_staff_id: string | null;
          created_by_name: string;
          sent_count: number;
          failed_count: number;
          skipped_count: number;
          created_at: string;
          sent_at: string | null;
        };
        Insert: {
          id?: string;
          company_id: string;
          name?: string;
          audience_kind: string;
          audience_city?: string;
          audience_zip?: string;
          include_punch?: boolean;
          subject: string;
          body_text: string;
          status?: string;
          created_by_staff_id?: string | null;
          created_by_name?: string;
          sent_count?: number;
          failed_count?: number;
          skipped_count?: number;
          created_at?: string;
          sent_at?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["email_campaigns"]["Insert"]>;
        Relationships: [];
      };
      email_campaign_sends: {
        Row: {
          id: string;
          company_id: string;
          campaign_id: string;
          contact_id: string | null;
          job_id: string | null;
          email: string;
          recipient_name: string;
          subject: string;
          status: string;
          error: string;
          resend_id: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          company_id: string;
          campaign_id: string;
          contact_id?: string | null;
          job_id?: string | null;
          email: string;
          recipient_name?: string;
          subject?: string;
          status: string;
          error?: string;
          resend_id?: string;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["email_campaign_sends"]["Insert"]>;
        Relationships: [];
      };
      email_unsubscribes: {
        Row: {
          id: string;
          company_id: string;
          email: string;
          token: string;
          unsubscribed_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          company_id: string;
          email: string;
          token: string;
          unsubscribed_at?: string | null;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["email_unsubscribes"]["Insert"]>;
        Relationships: [];
      };
      voice_agents: {
        Row: {
          id: string;
          company_id: string;
          staff_id: string;
          elevenlabs_agent_id: string;
          inbound_number: string;
          webhook_token: string;
          enabled: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          company_id: string;
          staff_id: string;
          elevenlabs_agent_id?: string;
          inbound_number?: string;
          webhook_token: string;
          enabled?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["voice_agents"]["Insert"]>;
        Relationships: [];
      };
      calling_settings: {
        Row: {
          company_id: string;
          enabled: boolean;
          office_line: string;
          livekit_outbound_trunk_id: string;
          livekit_inbound_trunk_id: string;
          livekit_dispatch_rule_id: string;
          webhook_token: string;
          recording_enabled: boolean;
          consent_notice: string;
          play_consent_on_outbound: boolean;
          play_consent_on_inbound: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          company_id: string;
          enabled?: boolean;
          office_line?: string;
          livekit_outbound_trunk_id?: string;
          livekit_inbound_trunk_id?: string;
          livekit_dispatch_rule_id?: string;
          webhook_token?: string;
          recording_enabled?: boolean;
          consent_notice?: string;
          play_consent_on_outbound?: boolean;
          play_consent_on_inbound?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["calling_settings"]["Insert"]>;
        Relationships: [];
      };
      call_endpoints: {
        Row: {
          id: string;
          company_id: string;
          staff_id: string;
          kind: string;
          phone: string;
          enabled: boolean;
          priority: number;
          ring_timeout_seconds: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          company_id: string;
          staff_id: string;
          kind: string;
          phone?: string;
          enabled?: boolean;
          priority?: number;
          ring_timeout_seconds?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["call_endpoints"]["Insert"]>;
        Relationships: [];
      };
      call_queues: {
        Row: {
          id: string;
          company_id: string;
          name: string;
          strategy: string;
          fallback: string;
          fallback_voice_agent_staff_id: string | null;
          ring_timeout_seconds: number;
          enabled: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          company_id: string;
          name: string;
          strategy?: string;
          fallback?: string;
          fallback_voice_agent_staff_id?: string | null;
          ring_timeout_seconds?: number;
          enabled?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["call_queues"]["Insert"]>;
        Relationships: [];
      };
      call_queue_members: {
        Row: {
          id: string;
          company_id: string;
          queue_id: string;
          staff_id: string;
          use_softphone: boolean;
          use_cell: boolean;
          use_app: boolean;
          created_at: string;
        };
        Insert: {
          id?: string;
          company_id: string;
          queue_id: string;
          staff_id: string;
          use_softphone?: boolean;
          use_cell?: boolean;
          use_app?: boolean;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["call_queue_members"]["Insert"]>;
        Relationships: [];
      };
      call_routes: {
        Row: {
          id: string;
          company_id: string;
          match_number: string;
          target_type: string;
          target_queue_id: string | null;
          target_staff_id: string | null;
          priority: number;
          enabled: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          company_id: string;
          match_number?: string;
          target_type: string;
          target_queue_id?: string | null;
          target_staff_id?: string | null;
          priority?: number;
          enabled?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["call_routes"]["Insert"]>;
        Relationships: [];
      };
      call_sessions: {
        Row: {
          id: string;
          company_id: string;
          direction: string;
          room_name: string;
          from_number: string;
          to_number: string;
          status: string;
          queue_id: string | null;
          answered_staff_id: string | null;
          contact_id: string | null;
          job_id: string | null;
          opportunity_id: string | null;
          caller_participant_identity: string;
          livekit_sip_call_id: string;
          disposition: string;
          duration_seconds: number | null;
          recording_url: string;
          transcript: string;
          recording_status: string;
          metadata: Json;
          started_at: string;
          answered_at: string | null;
          ended_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          company_id: string;
          direction: string;
          room_name: string;
          from_number?: string;
          to_number?: string;
          status?: string;
          queue_id?: string | null;
          answered_staff_id?: string | null;
          contact_id?: string | null;
          job_id?: string | null;
          opportunity_id?: string | null;
          caller_participant_identity?: string;
          livekit_sip_call_id?: string;
          disposition?: string;
          duration_seconds?: number | null;
          recording_url?: string;
          transcript?: string;
          recording_status?: string;
          metadata?: Json;
          started_at?: string;
          answered_at?: string | null;
          ended_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["call_sessions"]["Insert"]>;
        Relationships: [];
      };
      call_legs: {
        Row: {
          id: string;
          company_id: string;
          session_id: string;
          staff_id: string | null;
          kind: string;
          phone: string;
          participant_identity: string;
          status: string;
          started_at: string;
          answered_at: string | null;
          ended_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          company_id: string;
          session_id: string;
          staff_id?: string | null;
          kind: string;
          phone?: string;
          participant_identity?: string;
          status?: string;
          started_at?: string;
          answered_at?: string | null;
          ended_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["call_legs"]["Insert"]>;
        Relationships: [];
      };
      leads: {
        Row: {
          id: string;
          company_id: string;
          opportunity_id: string | null;
          job_id: string | null;
          status: string;
          assigned_to: string | null;
          assigned_by: string | null;
          passed_back_by: string | null;
          passed_back_by_name: string | null;
          passback_reason: string | null;
          handoff_note: string | null;
          homeowner_name: string;
          street: string;
          city: string;
          service_type: string;
          source: string;
          phone: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          company_id: string;
          opportunity_id?: string | null;
          job_id?: string | null;
          status?: string;
          assigned_to?: string | null;
          assigned_by?: string | null;
          passed_back_by?: string | null;
          passed_back_by_name?: string | null;
          passback_reason?: string | null;
          handoff_note?: string | null;
          homeowner_name?: string;
          street?: string;
          city?: string;
          service_type?: string;
          source?: string;
          phone?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["leads"]["Insert"]>;
        Relationships: [];
      };
      lead_activity: {
        Row: {
          id: string;
          lead_id: string;
          user_id: string;
          author_name: string;
          kind: string;
          body: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          lead_id: string;
          user_id: string;
          author_name: string;
          kind: string;
          body: string;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["lead_activity"]["Insert"]>;
        Relationships: [];
      };
      device_tokens: {
        Row: {
          id: string;
          user_id: string;
          company_id: string;
          token: string;
          platform: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          company_id: string;
          token: string;
          platform?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["device_tokens"]["Insert"]>;
        Relationships: [];
      };
      admin_push_outbox: {
        Row: {
          id: string;
          event: string;
          payload: Json;
          created_at: string;
          sent_at: string | null;
        };
        Insert: {
          id?: string;
          event: string;
          payload: Json;
          created_at?: string;
          sent_at?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["admin_push_outbox"]["Insert"]>;
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      permit_sweep_context: {
        Args: Record<string, never>;
        Returns: Json;
      };
      permit_commit_sweep: {
        Args: { p_plan: Json };
        Returns: Json;
      };
      leave_staff_notice: {
        Args: {
          p_company: string;
          p_profile: string;
          p_kind: string;
          p_body: string;
          p_href: string;
        };
        Returns: undefined;
      };
      notification_allows: {
        Args: { p_staff_id: string; p_kind: string; p_channel: string };
        Returns: boolean;
      };
      notification_allows_email: {
        Args: { p_email: string; p_kind: string; p_channel: string };
        Returns: boolean;
      };
      website_chat_lookup: {
        Args: { p_slug: string };
        Returns: Json;
      };
      website_chat_start: {
        Args: { p_slug: string; p_owner?: string };
        Returns: Json;
      };
      website_chat_post: {
        Args: { p_token: string; p_body: string };
        Returns: Json;
      };
      website_chat_read: {
        Args: { p_token: string };
        Returns: Json;
      };
      website_chat_office_list: {
        Args: Record<string, never>;
        Returns: Json;
      };
      website_chat_office_reply: {
        Args: { p_chat_id: string; p_body: string };
        Returns: Json;
      };
      website_chat_intake: {
        Args: {
          p_token: string;
          p_name: string;
          p_phone: string;
          p_street: string;
          p_email?: string;
          p_city?: string;
          p_state?: string;
          p_postal?: string;
          p_market?: string;
          p_trades?: string;
          p_first?: string;
          p_last?: string;
        };
        Returns: Json;
      };
      website_chat_choose: {
        Args: { p_token: string; p_channel: string };
        Returns: Json;
      };
      voice_agent_intake: {
        Args: {
          p_token: string;
          p_phone: string;
          p_first_name?: string;
          p_last_name?: string;
          p_email?: string;
          p_street?: string;
          p_city?: string;
          p_state?: string;
          p_postal_code?: string;
          p_notes?: string;
          p_transcript?: string;
          p_duration_seconds?: number | null;
        };
        Returns: Json;
      };
      voice_agent_lookup: {
        Args: { p_token: string; p_phone: string; p_email?: string };
        Returns: Json;
      };
      voice_agent_book: {
        Args: {
          p_token: string;
          p_title: string;
          p_starts_at: string;
          p_ends_at?: string | null;
          p_job_id?: string | null;
          p_opportunity_id?: string | null;
          p_kind?: string;
          p_notes?: string;
          p_location?: string;
        };
        Returns: Json;
      };
      voice_agent_log: {
        Args: {
          p_token: string;
          p_body: string;
          p_job_id?: string | null;
          p_opportunity_id?: string | null;
          p_type?: string;
        };
        Returns: Json;
      };
      company_subscription_active: {
        Args: Record<string, never>;
        Returns: boolean;
      };
      voice_lead_assign_context: {
        Args: { p_token: string; p_opportunity_id: string };
        Returns: Json;
      };
      qbwc_request_vendor_sync: {
        Args: Record<string, never>;
        Returns: Json;
      };
      qbwc_save_vendors: {
        Args: {
          p_ticket: string;
          p_vendors?: Json;
          p_iterator_id?: string;
          p_done?: boolean;
          p_abort?: boolean;
        };
        Returns: Json;
      };
      save_qbo_tokens: {
        Args: {
          p_realm_id: string;
          p_company_name: string;
          p_sandbox: boolean;
          p_refresh_token: string;
          p_access_token: string;
          p_token_expires_at: string;
          p_refresh_token_expires_at?: string | null;
        };
        Returns: undefined;
      };
      qbo_credentials: {
        Args: Record<string, never>;
        Returns: {
          realm_id: string;
          company_name: string;
          sandbox: boolean;
          linked: boolean;
          refresh_token: string;
          access_token: string;
          token_expires_at: string | null;
          refresh_token_expires_at: string | null;
        }[];
      };
      disconnect_qbo: {
        Args: Record<string, never>;
        Returns: undefined;
      };
      upsert_qbo_entity_map: {
        Args: {
          p_kind: string;
          p_local_id: string;
          p_qbo_id: string;
          p_qbo_sync_token?: string;
          p_display_name?: string;
        };
        Returns: undefined;
      };
      save_google_calendar_tokens: {
        Args: {
          p_staff_id: string;
          p_google_email: string;
          p_calendar_id: string;
          p_refresh_token: string;
          p_access_token: string;
          p_token_expires_at: string;
        };
        Returns: undefined;
      };
      google_calendar_credentials: {
        Args: { target_staff_id: string };
        Returns: {
          refresh_token: string | null;
          access_token: string | null;
          token_expires_at: string | null;
          google_email: string;
          google_calendar_id: string;
        }[];
      };
      disconnect_google_calendar: {
        Args: { p_staff_id: string };
        Returns: undefined;
      };
      save_gmail_tokens: {
        Args: {
          p_staff_id: string;
          p_google_email: string;
          p_refresh_token: string;
          p_access_token: string;
          p_token_expires_at: string;
        };
        Returns: string;
      };
      gmail_credentials: {
        Args: { target_staff_id: string };
        Returns: {
          account_id: string;
          refresh_token: string | null;
          access_token: string | null;
          token_expires_at: string | null;
          google_email: string;
        }[];
      };
      disconnect_gmail: {
        Args: { p_staff_id: string };
        Returns: undefined;
      };
      save_dropbox_tokens: {
        Args: {
          p_dropbox_account_id: string;
          p_dropbox_email: string;
          p_display_name: string;
          p_refresh_token: string;
          p_access_token: string;
          p_token_expires_at: string;
        };
        Returns: string;
      };
      dropbox_credentials: {
        Args: Record<string, never>;
        Returns: {
          account_id: string;
          refresh_token: string;
          access_token: string;
          token_expires_at: string | null;
          dropbox_email: string;
          dropbox_account_id: string;
          display_name: string;
        }[];
      };
      disconnect_dropbox: {
        Args: Record<string, never>;
        Returns: undefined;
      };
      record_dropbox_event: {
        Args: {
          p_job_id: string;
          p_action: string;
          p_folder_id: string;
          p_folder_path: string;
          p_file_id: string;
          p_file_name: string;
        };
        Returns: string;
      };
      link_job_dropbox_folder: {
        Args: {
          p_job_id: string;
          p_folder_id: string;
          p_folder_path: string;
          p_folder_name: string;
        };
        Returns: string;
      };
      unlink_job_dropbox_folder: {
        Args: { p_job_id: string };
        Returns: undefined;
      };
      can_view_staff_calendar: {
        Args: { target_staff_id: string };
        Returns: boolean;
      };
      shared_estimate: {
        Args: { p_token: string };
        Returns: Json;
      };
      estimate_guest_share_path: {
        Args: { p_id: string };
        Returns: string;
      };
      shared_portal: {
        Args: { p_token: string };
        Returns: Json;
      };
      shared_realtor_portal: {
        Args: { p_token: string };
        Returns: Json;
      };
      realtor_listing_watches: {
        Args: Record<string, never>;
        Returns: Json;
      };
      automation_due_runs: {
        Args: Record<string, never>;
        Returns: Json;
      };
      automation_mark_run: {
        Args: {
          p_id: string;
          p_status: string;
          p_delivery?: string;
          p_error?: string;
          p_preview?: string;
          p_scheduled?: string;
          p_cursor?: string;
        };
        Returns: Json;
      };
      automation_claim_wait: {
        Args: { p_id: string };
        Returns: Json;
      };
      automation_waiting_replies: {
        Args: { p_company_id: string; p_phone: string };
        Returns: Json;
      };
      automation_add_task: {
        Args: {
          p_company_id: string;
          p_title: string;
          p_job_id?: string;
          p_assignee?: string;
        };
        Returns: Json;
      };
      automation_upcoming_event_matches: {
        Args: Record<string, never>;
        Returns: Json;
      };
      automation_inbound_matches: {
        Args: Record<string, never>;
        Returns: Json;
      };
      automation_insert_run: {
        Args: { p_run: Json };
        Returns: Json;
      };
      automation_apply_job: {
        Args: {
          p_job_id: string;
          p_set_value: boolean;
          p_value: number;
          p_stage: string;
          p_note: string;
        };
        Returns: Json;
      };
      log_job_email_activity: {
        Args: {
          p_job_id: string;
          p_body: string;
          p_author: string;
          p_resend_id: string;
          p_email_status: string;
        };
        Returns: string | null;
      };
      automation_estimate_bundle: {
        Args: { p_estimate_id: string };
        Returns: Json;
      };
      automation_job_phones: {
        Args: { p_job_id: string };
        Returns: Json;
      };
      automation_share_context: {
        Args: { p_token: string };
        Returns: Json;
      };
      company_email_templates: {
        Args: { p_company_id: string };
        Returns: Json;
      };
      due_task_reminders: {
        Args: Record<string, never>;
        Returns: {
          task_id: string;
          company_id: string;
          title: string;
          due_at: string;
          assignee: string;
          notes: string;
          related_type: Database["public"]["Enums"]["entity_kind"] | null;
          related_id: string | null;
          assignee_email: string;
          assignee_name: string;
          company_name: string;
          company_email: string;
        }[];
      };
      mark_task_reminded: {
        Args: { p_task_id: string };
        Returns: undefined;
      };
      ingest_realtor_listing_browse: {
        Args: {
          p_company_id: string;
          p_contact_id: string;
          p_source_url?: string;
          p_listings?: Json;
          p_error?: string;
        };
        Returns: Json;
      };
      submit_portal_referral: {
        Args: {
          p_token: string;
          p_referred_name: string;
          p_referred_phone?: string;
          p_referred_email?: string;
          p_notes?: string;
          p_job_id?: string | null;
        };
        Returns: Json;
      };
      shared_invoice: {
        Args: { p_token: string };
        Returns: Json;
      };
      shared_change_order: {
        Args: { p_token: string };
        Returns: Json;
      };
      sign_shared_change_order: {
        Args: { p_token: string; p_signer_name: string; p_signature: string };
        Returns: Json;
      };
      decline_shared_change_order: {
        Args: { p_token: string };
        Returns: Json;
      };
      stripe_open_balance: {
        Args: { p_token: string; p_kind: string; p_deposit_amount?: number };
        Returns: Json;
      };
      stripe_record_pending_payment: {
        Args: {
          p_company_id: string;
          p_invoice_id: string | null;
          p_estimate_id: string | null;
          p_job_id: string | null;
          p_amount: number;
          p_paid_at: string;
          p_payment_intent: string;
          p_checkout_session: string;
          p_reference: string;
        };
        Returns: Json;
      };
      stripe_verify_company_webhook: {
        Args: { p_token: string; p_payload: string; p_header: string };
        Returns: Json;
      };
      stripe_company_status: {
        Args: Record<string, never>;
        Returns: Json;
      };
      cassio_line_status: {
        Args: Record<string, never>;
        Returns: Json;
      };
      cassio_line_set_book: {
        Args: { p_mcp_token: string; p_ready: boolean };
        Returns: Json;
      };
      cassio_estimate_activity: {
        Args: { p_token: string; p_query: string };
        Returns: Json;
      };
      cassio_recent_updates: {
        Args: { p_token: string };
        Returns: Json;
      };
      cassio_line_send_target: {
        Args: { p_staff_id: string };
        Returns: Json;
      };
      cassio_mcp_context: {
        Args: { p_token: string };
        Returns: Json;
      };
      cassio_seed_issue: {
        Args: Record<string, never>;
        Returns: Json;
      };
      cassio_seed_pending: {
        Args: Record<string, never>;
        Returns: Json;
      };
      cassio_seed_save: {
        Args: { p_chat_id: string };
        Returns: Json;
      };
      cassio_seed_clear: {
        Args: Record<string, never>;
        Returns: Json;
      };
      cassio_action_remember: {
        Args: { p_token: string; p_kind: string; p_payload: Json; p_summary: string };
        Returns: Json;
      };
      cassio_visible_client: {
        Args: { p_token: string; p_query: string };
        Returns: Json;
      };
      cassio_visible_job: {
        Args: { p_token: string; p_query: string };
        Returns: Json;
      };
      cassio_job_notes: {
        Args: { p_token: string; p_query: string };
        Returns: Json;
      };
      cassio_draft_estimate: {
        Args: { p_token: string; p_query: string; p_template: string; p_squares?: number };
        Returns: Json;
      };
      cassio_lead_status: {
        Args: { p_token: string; p_query: string };
        Returns: Json;
      };
      cassio_action_commit: {
        Args: { p_token: string; p_kind: string };
        Returns: Json;
      };
      cassio_line_save: {
        Args: {
          p_line_id: string;
          p_line_number: string;
          p_group_id: string;
          p_your_number: string;
          p_active: boolean;
          p_managed_by: string;
          p_profile_name: string;
          p_token_hint: string;
          p_credits_left: number;
          p_api_token: string;
        };
        Returns: Json;
      };
      cassio_line_disconnect: {
        Args: Record<string, never>;
        Returns: Json;
      };
      cassio_line_secret: {
        Args: Record<string, never>;
        Returns: string;
      };
      photon_company_status: {
        Args: Record<string, never>;
        Returns: Json;
      };
      photon_inbound_company: {
        Args: { p_token: string };
        Returns: Json;
      };
      photon_company_save: {
        Args: {
          p_project_id: string;
          p_project_secret: string;
          p_project_name: string;
          p_secret_hint: string;
        };
        Returns: Json;
      };
      photon_company_disconnect: {
        Args: Record<string, never>;
        Returns: Json;
      };
      photon_company_set_line: {
        Args: { p_phone: string };
        Returns: Json;
      };
      photon_outbound_config: {
        Args: Record<string, never>;
        Returns: Json;
      };
      photon_outbound_for_voice: {
        Args: { p_token: string };
        Returns: Json;
      };
      calling_company_status: {
        Args: Record<string, never>;
        Returns: Json;
      };
      calling_company_save: {
        Args: {
          p_enabled: boolean;
          p_office_line: string;
          p_livekit_outbound_trunk_id?: string;
          p_livekit_inbound_trunk_id?: string;
          p_livekit_dispatch_rule_id?: string;
          p_recording_enabled?: boolean | null;
          p_consent_notice?: string | null;
          p_play_consent_on_outbound?: boolean | null;
          p_play_consent_on_inbound?: boolean | null;
        };
        Returns: Json;
      };
      calling_cancel_leg: {
        Args: { p_leg_id: string };
        Returns: Json;
      };
      calling_inbound_company: {
        Args: { p_token: string };
        Returns: Json;
      };
      calling_settings_for_company: {
        Args: { p_company: string };
        Returns: Json;
      };
      calling_match_contact: {
        Args: { p_company: string; p_phone: string };
        Returns: Json;
      };
      calling_resolve_route: {
        Args: { p_company: string; p_to_number: string };
        Returns: Json;
      };
      calling_ring_targets: {
        Args: { p_company: string; p_queue_id: string | null; p_staff_id: string | null };
        Returns: Json;
      };
      calling_start_session: {
        Args: {
          p_company: string;
          p_direction: string;
          p_room_name: string;
          p_from_number: string;
          p_to_number: string;
          p_queue_id?: string | null;
          p_caller_participant_identity?: string;
          p_livekit_sip_call_id?: string;
          p_metadata?: Json;
        };
        Returns: Json;
      };
      calling_add_leg: {
        Args: {
          p_session_id: string;
          p_staff_id: string | null;
          p_kind: string;
          p_phone?: string;
          p_participant_identity?: string;
        };
        Returns: Json;
      };
      calling_answer_leg: {
        Args: { p_leg_id: string; p_participant_identity?: string };
        Returns: Json;
      };
      calling_end_session: {
        Args: {
          p_session_id: string;
          p_status?: string;
          p_disposition?: string;
          p_duration_seconds?: number | null;
        };
        Returns: Json;
      };
      calling_log_activity: {
        Args: { p_session_id: string };
        Returns: Json;
      };
      calling_ensure_default_endpoints: {
        Args: { p_staff_id: string };
        Returns: Json;
      };
      calling_get_session: {
        Args: { p_session_id: string };
        Returns: Json;
      };
      calling_get_leg: {
        Args: { p_leg_id: string };
        Returns: Json;
      };
      calling_set_leg_identity: {
        Args: { p_leg_id: string; p_identity: string };
        Returns: Json;
      };
      calling_fail_leg: {
        Args: { p_leg_id: string };
        Returns: Json;
      };
      calling_queue_fallback: {
        Args: { p_queue_id: string | null };
        Returns: Json;
      };
      calling_voice_agent_number: {
        Args: { p_company: string; p_staff_id: string };
        Returns: Json;
      };
      calling_find_session_by_room: {
        Args: { p_room_name: string };
        Returns: Json;
      };
      calling_incoming_for_staff: {
        Args: { p_staff_id: string };
        Returns: Json;
      };
      stripe_company_set_keys: {
        Args: { p_secret_key: string; p_webhook_secret: string };
        Returns: Json;
      };
      stripe_company_request_revoke: {
        Args: { p_requested_by: string };
        Returns: Json;
      };
      stripe_enabled_for_token: {
        Args: { p_token: string };
        Returns: boolean;
      };
      stripe_secret_for_token: {
        Args: { p_token: string };
        Returns: string;
      };
      stripe_match_webhook: {
        Args: { p_payload: string; p_header: string };
        Returns: Json;
      };
      stripe_apply_company_revokes: {
        Args: Record<string, never>;
        Returns: undefined;
      };
      shared_page: {
        Args: { p_token: string };
        Returns: Json;
      };
      shared_marketing_material: {
        Args: { p_token: string };
        Returns: Json;
      };
      record_marketing_event: {
        Args: { p_token: string; p_kind: string };
        Returns: undefined;
      };
      email_unsubscribe_info: {
        Args: { p_token: string };
        Returns: Json;
      };
      unsubscribe_email_campaign: {
        Args: { p_token: string };
        Returns: Json;
      };
      shared_job_file: {
        Args: { p_token: string };
        Returns: Json;
      };
      storage_share_access: {
        Args: { p_token: string; p_path: string };
        Returns: boolean;
      };
      shared_card: {
        Args: { p_company: string; p_person: string };
        Returns: Json;
      };
      resolve_card_alias: {
        Args: { p_company: string; p_person: string };
        Returns: string;
      };
      shared_card_by_short: {
        Args: { p_short: string };
        Returns: Json;
      };
      resolve_card_alias_by_short: {
        Args: { p_short: string };
        Returns: string;
      };
      record_card_event: {
        Args: {
          p_company: string;
          p_person: string;
          p_kind: string;
          p_detail?: string;
          p_ip?: string;
          p_user_agent?: string;
        };
        Returns: undefined;
      };
      card_event_totals: {
        Args: { p_since?: string | null };
        Returns: { staff_id: string; kind: string; total: number }[];
      };
      shared_link_sender: {
        Args: { p_token: string };
        Returns: Json;
      };
      sign_shared_estimate: {
        Args: { p_token: string; p_signer_name: string; p_signature: string };
        Returns: Json;
      };
      record_estimate_signature: {
        Args: {
          p_estimate_id: string;
          p_signer_name: string;
          p_signature_storage_path: string;
          p_client_event_id: string;
          p_signer_email?: string | null;
          p_signed_pdf_path?: string | null;
          p_method?: string | null;
          p_signer_role?: string | null;
        };
        Returns: Json;
      };
      finalize_estimate_acceptance: {
        Args: { p_estimate_id: string };
        Returns: Json;
      };
      create_invoice_draw: {
        Args: {
          p_client_request_id: string;
          p_estimate_id: string;
          p_kind: string;
          p_amount: number;
          p_title?: string | null;
          p_description?: string | null;
          p_name?: string | null;
          p_due_at?: string | null;
          p_percent?: number | null;
        };
        Returns: Json;
      };
      convert_estimate_to_invoice: {
        Args: {
          p_client_request_id: string;
          p_estimate_id: string;
          p_lines?: Json | null;
          p_name?: string | null;
          p_notes?: string | null;
          p_due_at?: string | null;
          p_terms?: string | null;
        };
        Returns: Json;
      };
      allocate_invoice_number: {
        Args: { p_company_id: string };
        Returns: string;
      };
      next_invoice_sequence: {
        Args: { p_company_id: string };
        Returns: number;
      };
      next_expense_sequence: {
        Args: { p_company_id: string };
        Returns: number;
      };
      shared_pay_at_close_application: {
        Args: { p_token: string; p_zip?: string | null };
        Returns: Json;
      };
      save_pay_at_close_application: {
        Args: { p_token: string; p_zip: string; p_answers: Json; p_fields: Json };
        Returns: Json;
      };
      submit_pay_at_close_application: {
        Args: {
          p_token: string;
          p_zip: string;
          p_answers: Json;
          p_fields: Json;
          p_authorizations: Json;
          p_ip?: string;
          p_user_agent?: string;
        };
        Returns: Json;
      };
      record_estimate_share_event: {
        Args: {
          p_token: string;
          p_kind: string;
          p_signer_name?: string;
          p_consent_text?: string;
          p_consent_version?: string;
          p_document_sha256?: string;
          p_document_snapshot?: Json;
          p_ip?: string;
          p_forwarded_for?: string;
          p_user_agent?: string;
          p_accept_language?: string;
          p_time_zone?: string;
          p_delivery_channel?: string;
          p_delivery_to?: string;
        };
        Returns: Json;
      };
      shared_estimate_audit: {
        Args: { p_token: string };
        Returns: Json;
      };
      log_estimate_opened: {
        Args: { p_token: string };
        Returns: Json;
      };
      select_shared_estimate_line: {
        Args: { p_token: string; p_line_id: string; p_selected: boolean };
        Returns: Json;
      };
      select_shared_estimate_package: {
        Args: { p_token: string; p_package: string };
        Returns: Json;
      };
      invite_preview: {
        Args: { p_token: string };
        Returns: {
          company_id: string;
          company_name: string;
          seat_name: string;
          seat_title: string;
          seat_role: Database["public"]["Enums"]["seat_role"];
          email: string;
          expires_at: string;
        }[];
      };
      claim_invite: {
        Args: { p_token: string };
        Returns: string;
      };
      invite_gate: {
        Args: { p_token: string };
        Returns: Json;
      };
      accept_invite: {
        Args: { p_token: string };
        Returns: Json;
      };
      decline_invite: {
        Args: { p_token: string };
        Returns: Json;
      };
      request_invite_renewal: {
        Args: { p_token: string };
        Returns: string;
      };
      save_invite_profile: {
        Args: { p_phone: string; p_radius: number; p_time_zone: string };
        Returns: undefined;
      };
      finish_invite_tools: {
        Args: Record<string, never>;
        Returns: undefined;
      };
      mark_onboarding_task: {
        Args: { p_task: string };
        Returns: undefined;
      };
      ingest_inbound_text: {
        Args: {
          p_from: string;
          p_body: string;
          p_handle?: string;
          p_media_url?: string;
          p_sent_at?: string | null;
          p_company_id?: string | null;
          p_kind?: string;
          p_detail?: string;
        };
        Returns: Json;
      };
      apply_imessage_revision: {
        Args: {
          p_company_id: string;
          p_handle: string;
          p_body: string;
          p_kind?: string;
          p_detail?: string;
        };
        Returns: Json;
      };
      eagleview_ingest_webhook: {
        Args: {
          p_token: string;
          p_reference_id?: string;
          p_report_id?: string;
          p_order_id?: string;
          p_status_id?: number | null;
          p_status_detail?: string;
        };
        Returns: Json;
      };
      companycam_ingest_photo: {
        Args: {
          p_token: string;
          p_project_id: string;
          p_photo_id: string;
          p_image_url: string;
          p_caption?: string;
          p_taken_on?: string | null;
        };
        Returns: Json;
      };
      companycam_photo_target: {
        Args: {
          p_token: string;
          p_project_id: string;
        };
        Returns: Json;
      };
      companycam_store_photo: {
        Args: {
          p_token: string;
          p_project_id: string;
          p_photo_id: string;
          p_image_url: string;
          p_storage_path: string;
          p_caption?: string;
          p_taken_on?: string | null;
        };
        Returns: Json;
      };
      companycam_remove_photo: {
        Args: {
          p_token: string;
          p_project_id: string;
          p_photo_id: string;
        };
        Returns: Json;
      };
      companycam_webhook_access: {
        Args: { p_token: string };
        Returns: Json;
      };
      companycam_address_candidates: {
        Args: { p_token: string; p_postal: string };
        Returns: Json;
      };
      companycam_save_auto_link: {
        Args: {
          p_token: string;
          p_job_id: string;
          p_project_id: string;
          p_project_name: string;
          p_project_url: string;
          p_address_line: string;
        };
        Returns: Json;
      };
      qbwc_upsert_connector: {
        Args: { p_password: string; p_item_name?: string };
        Returns: Json;
      };
      qbwc_authenticate: {
        Args: { p_username: string; p_password: string };
        Returns: Json;
      };
      qbwc_next_work: {
        Args: { p_ticket: string };
        Returns: Json;
      };
      qbwc_apply_response: {
        Args: {
          p_ticket: string;
          p_action: string;
          p_next_step?: string;
          p_txn_id?: string;
          p_error?: string;
          p_customer_name?: string;
          p_customer_list_id?: string;
          p_job_list_id?: string;
          p_account_list_id?: string;
        };
        Returns: Json;
      };
      qbwc_get_last_error: {
        Args: { p_ticket: string };
        Returns: string;
      };
      qbwc_close: {
        Args: { p_ticket: string };
        Returns: Json;
      };
      hail_at_point: {
        Args: { p_lat: number; p_lng: number; p_since_days?: number };
        Returns: {
          storm_id: string;
          storm_date: string;
          started_at: string;
          ended_at: string;
          radar_site: string;
          storm_max_in: number;
          max_band_in: number;
          distance_to_core_mi: number;
          passed_over_start: string;
          passed_over_end: string;
          estimated_passage_at: string;
          lsr_size_in: number | null;
          lsr_place: string | null;
          lsr_reported_at: string | null;
          jobs_in_swath: number;
        }[];
      };
      allocate_estimate_number: {
        Args: Record<string, never>;
        Returns: string;
      };
    };
    Enums: {
      pipeline_stage:
        | "pursuing"
        | "estimating"
        | "inspection"
        | "bid_submitted"
        | "interview"
        | "supplementing"
        | "awarded"
        | "lost"
        | "unqualified";
      job_status: "precon" | "in_progress" | "punch" | "complete" | "on_hold";
      project_type:
        | "restoration"
        | "remodel"
        | "roofing"
        | "exterior"
        | "addition"
        | "commercial"
        | "multifamily"
        | "healthcare"
        | "education"
        | "industrial"
        | "hospitality"
        | "civic"
        | "tenant_improvement";
      delivery_method:
        | "insurance_claim"
        | "fixed_price"
        | "time_and_materials"
        | "design_bid_build"
        | "cm_at_risk"
        | "design_build"
        | "gc_mp";
      client_type:
        | "owner"
        | "developer"
        | "public"
        | "healthcare_system"
        | "architect"
        | "insurance"
        | "realtor"
        | "trade_partner";
      activity_type: "note" | "call" | "email" | "meeting" | "site_walk" | "stage_change" | "audit" | "text";
      entity_kind: "opportunity" | "job" | "client";
      seat_role:
        | "company_admin"
        | "director"
        | "business_development"
        | "team_lead"
        | "team_admin"
        | "project_manager"
        | "estimator"
        | "superintendent"
        | "accountant";
      catalog_kind: "labor" | "material" | "equipment" | "allowance" | "subcontract";
      estimate_status: "draft" | "sent" | "viewed" | "accepted" | "declined";
      invoice_status: "draft" | "sent" | "partial" | "paid" | "overdue" | "void";
      event_kind: "site_walk" | "pre_bid" | "inspection" | "production" | "repair" | "meeting" | "punch";
      photo_category: "before" | "progress" | "after" | "issue";
    };
    CompositeTypes: Record<string, never>;
  };
};
