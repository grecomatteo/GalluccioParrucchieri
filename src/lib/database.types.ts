export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  public: {
    Tables: {
      appuntamenti: {
        Row: {
          aggiornato_il: string;
          annullato_il: string | null;
          barbiere_id: string;
          chiusura_id: string | null;
          cliente_id: string | null;
          cliente_senza_app_id: string | null;
          confermato_il: string | null;
          creato_da: string | null;
          creato_il: string;
          fuori_orario_ok: boolean;
          id: string;
          motivo_annullamento: Database['public']['Enums']['motivo_annullamento'] | null;
          periodo: unknown;
          prezzo_centesimi: number;
          serie_id: string | null;
          servizio_id: string;
          sostituisce_id: string | null;
          stato: Database['public']['Enums']['stato_appuntamento'];
        };
        ComputedFields: never;
        Insert: {
          aggiornato_il?: string;
          annullato_il?: string | null;
          barbiere_id: string;
          chiusura_id?: string | null;
          cliente_id?: string | null;
          cliente_senza_app_id?: string | null;
          confermato_il?: string | null;
          creato_da?: string | null;
          creato_il?: string;
          fuori_orario_ok?: boolean;
          id?: string;
          motivo_annullamento?: Database['public']['Enums']['motivo_annullamento'] | null;
          periodo: unknown;
          prezzo_centesimi: number;
          serie_id?: string | null;
          servizio_id: string;
          sostituisce_id?: string | null;
          stato?: Database['public']['Enums']['stato_appuntamento'];
        };
        Update: {
          aggiornato_il?: string;
          annullato_il?: string | null;
          barbiere_id?: string;
          chiusura_id?: string | null;
          cliente_id?: string | null;
          cliente_senza_app_id?: string | null;
          confermato_il?: string | null;
          creato_da?: string | null;
          creato_il?: string;
          fuori_orario_ok?: boolean;
          id?: string;
          motivo_annullamento?: Database['public']['Enums']['motivo_annullamento'] | null;
          periodo?: unknown;
          prezzo_centesimi?: number;
          serie_id?: string | null;
          servizio_id?: string;
          sostituisce_id?: string | null;
          stato?: Database['public']['Enums']['stato_appuntamento'];
        };
        Relationships: [
          {
            foreignKeyName: 'appuntamenti_barbiere_id_fkey';
            columns: ['barbiere_id'];
            isOneToOne: false;
            referencedRelation: 'barbieri';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'appuntamenti_chiusura_id_fkey';
            columns: ['chiusura_id'];
            isOneToOne: false;
            referencedRelation: 'chiusure';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'appuntamenti_cliente_id_fkey';
            columns: ['cliente_id'];
            isOneToOne: false;
            referencedRelation: 'profili';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'appuntamenti_cliente_senza_app_id_fkey';
            columns: ['cliente_senza_app_id'];
            isOneToOne: false;
            referencedRelation: 'clienti_senza_app';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'appuntamenti_serie_id_fkey';
            columns: ['serie_id'];
            isOneToOne: false;
            referencedRelation: 'serie_appuntamenti';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'appuntamenti_servizio_id_fkey';
            columns: ['servizio_id'];
            isOneToOne: false;
            referencedRelation: 'servizi';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'appuntamenti_sostituisce_id_fkey';
            columns: ['sostituisce_id'];
            isOneToOne: false;
            referencedRelation: 'appuntamenti';
            referencedColumns: ['id'];
          },
        ];
      };
      avvisi: {
        Row: {
          a_chi: string;
          accodati_il: string | null;
          aggiornato_il: string;
          azione: string | null;
          barbiere_id: string | null;
          concluso_il: string | null;
          creato_il: string;
          email: boolean;
          fatti_fino_a: string | null;
          id: string;
          invia_il: string;
          inviati: number;
          richiesta: string;
          saltati: number;
          settimane: number | null;
          stato: Database['public']['Enums']['stato_avviso'];
          testo: string;
          titolo: string;
        };
        ComputedFields: never;
        Insert: {
          a_chi: string;
          accodati_il?: string | null;
          aggiornato_il?: string;
          azione?: string | null;
          barbiere_id?: string | null;
          concluso_il?: string | null;
          creato_il?: string;
          email?: boolean;
          fatti_fino_a?: string | null;
          id?: string;
          invia_il: string;
          inviati?: number;
          richiesta: string;
          saltati?: number;
          settimane?: number | null;
          stato?: Database['public']['Enums']['stato_avviso'];
          testo: string;
          titolo: string;
        };
        Update: {
          a_chi?: string;
          accodati_il?: string | null;
          aggiornato_il?: string;
          azione?: string | null;
          barbiere_id?: string | null;
          concluso_il?: string | null;
          creato_il?: string;
          email?: boolean;
          fatti_fino_a?: string | null;
          id?: string;
          invia_il?: string;
          inviati?: number;
          richiesta?: string;
          saltati?: number;
          settimane?: number | null;
          stato?: Database['public']['Enums']['stato_avviso'];
          testo?: string;
          titolo?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'avvisi_barbiere_id_fkey';
            columns: ['barbiere_id'];
            isOneToOne: false;
            referencedRelation: 'barbieri';
            referencedColumns: ['id'];
          },
        ];
      };
      avvisi_automatici: {
        Row: {
          aggiornato_il: string;
          attivo: boolean;
          attivo_da: string | null;
          azione: string | null;
          email: boolean;
          ora: string;
          sconto_giorni: number | null;
          sconto_percento: number | null;
          settimane: number | null;
          testo: string;
          tipo: string;
          titolo: string;
        };
        ComputedFields: never;
        Insert: {
          aggiornato_il?: string;
          attivo?: boolean;
          attivo_da?: string | null;
          azione?: string | null;
          email?: boolean;
          ora?: string;
          sconto_giorni?: number | null;
          sconto_percento?: number | null;
          settimane?: number | null;
          testo: string;
          tipo: string;
          titolo: string;
        };
        Update: {
          aggiornato_il?: string;
          attivo?: boolean;
          attivo_da?: string | null;
          azione?: string | null;
          email?: boolean;
          ora?: string;
          sconto_giorni?: number | null;
          sconto_percento?: number | null;
          settimane?: number | null;
          testo?: string;
          tipo?: string;
          titolo?: string;
        };
        Relationships: [];
      };
      avvisi_ricevuti: {
        Row: {
          automatico: string | null;
          avviso_id: string | null;
          azione: string | null;
          cliente_id: string;
          creato_il: string;
          id: string;
          letto_il: string | null;
          occorrenza: string | null;
          scade_il: string;
          sconto_fino_al: string | null;
          sconto_percento: number | null;
          testo: string;
          titolo: string;
        };
        ComputedFields: never;
        Insert: {
          automatico?: string | null;
          avviso_id?: string | null;
          azione?: string | null;
          cliente_id: string;
          creato_il?: string;
          id?: string;
          letto_il?: string | null;
          occorrenza?: string | null;
          scade_il: string;
          sconto_fino_al?: string | null;
          sconto_percento?: number | null;
          testo: string;
          titolo: string;
        };
        Update: {
          automatico?: string | null;
          avviso_id?: string | null;
          azione?: string | null;
          cliente_id?: string;
          creato_il?: string;
          id?: string;
          letto_il?: string | null;
          occorrenza?: string | null;
          scade_il?: string;
          sconto_fino_al?: string | null;
          sconto_percento?: number | null;
          testo?: string;
          titolo?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'avvisi_ricevuti_automatico_fkey';
            columns: ['automatico'];
            isOneToOne: false;
            referencedRelation: 'avvisi_automatici';
            referencedColumns: ['tipo'];
          },
          {
            foreignKeyName: 'avvisi_ricevuti_avviso_id_fkey';
            columns: ['avviso_id'];
            isOneToOne: false;
            referencedRelation: 'avvisi';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'avvisi_ricevuti_cliente_id_fkey';
            columns: ['cliente_id'];
            isOneToOne: false;
            referencedRelation: 'profili';
            referencedColumns: ['id'];
          },
        ];
      };
      barbieri: {
        Row: {
          attivo: boolean;
          creato_il: string;
          foto_percorso: string | null;
          id: string;
          nome: string;
          ordine: number;
          specialita: string;
        };
        ComputedFields: never;
        Insert: {
          attivo?: boolean;
          creato_il?: string;
          foto_percorso?: string | null;
          id?: string;
          nome: string;
          ordine?: number;
          specialita?: string;
        };
        Update: {
          attivo?: boolean;
          creato_il?: string;
          foto_percorso?: string | null;
          id?: string;
          nome?: string;
          ordine?: number;
          specialita?: string;
        };
        Relationships: [];
      };
      barbieri_servizi: {
        Row: {
          barbiere_id: string;
          durata_minuti: number | null;
          servizio_id: string;
        };
        ComputedFields: never;
        Insert: {
          barbiere_id: string;
          durata_minuti?: number | null;
          servizio_id: string;
        };
        Update: {
          barbiere_id?: string;
          durata_minuti?: number | null;
          servizio_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'barbieri_servizi_barbiere_id_fkey';
            columns: ['barbiere_id'];
            isOneToOne: false;
            referencedRelation: 'barbieri';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'barbieri_servizi_servizio_id_fkey';
            columns: ['servizio_id'];
            isOneToOne: false;
            referencedRelation: 'servizi';
            referencedColumns: ['id'];
          },
        ];
      };
      carte: {
        Row: {
          aggiornata_il: string;
          cliente_id: string | null;
          cliente_senza_app_id: string | null;
          creata_il: string;
          id: string;
          numero: number;
          timbri: number;
        };
        ComputedFields: never;
        Insert: {
          aggiornata_il?: string;
          cliente_id?: string | null;
          cliente_senza_app_id?: string | null;
          creata_il?: string;
          id?: string;
          numero?: never;
          timbri?: number;
        };
        Update: {
          aggiornata_il?: string;
          cliente_id?: string | null;
          cliente_senza_app_id?: string | null;
          creata_il?: string;
          id?: string;
          numero?: never;
          timbri?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'carte_cliente_id_fkey';
            columns: ['cliente_id'];
            isOneToOne: true;
            referencedRelation: 'profili';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'carte_cliente_senza_app_id_fkey';
            columns: ['cliente_senza_app_id'];
            isOneToOne: true;
            referencedRelation: 'clienti_senza_app';
            referencedColumns: ['id'];
          },
        ];
      };
      categorie: {
        Row: {
          aggiornata_il: string;
          ambito: string;
          attiva: boolean;
          id: string;
          nome: string;
          ordine: number;
        };
        ComputedFields: never;
        Insert: {
          aggiornata_il?: string;
          ambito: string;
          attiva?: boolean;
          id?: string;
          nome: string;
          ordine?: number;
        };
        Update: {
          aggiornata_il?: string;
          ambito?: string;
          attiva?: boolean;
          id?: string;
          nome?: string;
          ordine?: number;
        };
        Relationships: [];
      };
      chiusure: {
        Row: {
          barbiere_id: string | null;
          creato_il: string;
          id: string;
          motivo: string;
          periodo: unknown;
        };
        ComputedFields: never;
        Insert: {
          barbiere_id?: string | null;
          creato_il?: string;
          id?: string;
          motivo?: string;
          periodo: unknown;
        };
        Update: {
          barbiere_id?: string | null;
          creato_il?: string;
          id?: string;
          motivo?: string;
          periodo?: unknown;
        };
        Relationships: [
          {
            foreignKeyName: 'chiusure_barbiere_id_fkey';
            columns: ['barbiere_id'];
            isOneToOne: false;
            referencedRelation: 'barbieri';
            referencedColumns: ['id'];
          },
        ];
      };
      clienti_senza_app: {
        Row: {
          aggiornato_il: string;
          cognome: string | null;
          cognome_normalizzato: string | null;
          creato_da: string | null;
          creato_il: string;
          id: string;
          nome: string;
          nome_normalizzato: string | null;
          senza_carta_dal: string | null;
          telefono: string | null;
          telefono_cifre: string | null;
        };
        ComputedFields: never;
        Insert: {
          aggiornato_il?: string;
          cognome?: string | null;
          cognome_normalizzato?: never;
          creato_da?: string | null;
          creato_il?: string;
          id?: string;
          nome: string;
          nome_normalizzato?: never;
          senza_carta_dal?: string | null;
          telefono?: string | null;
          telefono_cifre?: never;
        };
        Update: {
          aggiornato_il?: string;
          cognome?: string | null;
          cognome_normalizzato?: never;
          creato_da?: string | null;
          creato_il?: string;
          id?: string;
          nome?: string;
          nome_normalizzato?: never;
          senza_carta_dal?: string | null;
          telefono?: string | null;
          telefono_cifre?: never;
        };
        Relationships: [];
      };
      dispositivi_notifiche: {
        Row: {
          creato_il: string;
          id: string;
          piattaforma: Database['public']['Enums']['piattaforma_dispositivo'];
          token: string;
          ultimo_uso: string;
          utente_id: string;
        };
        ComputedFields: never;
        Insert: {
          creato_il?: string;
          id?: string;
          piattaforma: Database['public']['Enums']['piattaforma_dispositivo'];
          token: string;
          ultimo_uso?: string;
          utente_id: string;
        };
        Update: {
          creato_il?: string;
          id?: string;
          piattaforma?: Database['public']['Enums']['piattaforma_dispositivo'];
          token?: string;
          ultimo_uso?: string;
          utente_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'dispositivi_notifiche_utente_id_fkey';
            columns: ['utente_id'];
            isOneToOne: false;
            referencedRelation: 'profili';
            referencedColumns: ['id'];
          },
        ];
      };
      impostazioni_salone: {
        Row: {
          aggiornato_il: string;
          android_store: string | null;
          android_versione_minima: string | null;
          android_versione_pubblicata: string | null;
          avvisi_per_cliente: number;
          carta_premio_testo: string;
          carta_sconto_percento: number;
          carta_timbri: number;
          citta: string | null;
          email_al_giorno: number;
          email_promozionali_al_giorno: number;
          fuso_orario: string;
          giorni_conferma: number;
          giorni_prenotabili: number;
          id: boolean;
          indirizzo: string | null;
          instagram: string | null;
          ios_store: string | null;
          ios_versione_minima: string | null;
          ios_versione_pubblicata: string | null;
          latitudine: number | null;
          longitudine: number | null;
          max_modifiche_giornaliere: number;
          minuti_preavviso: number;
          minuti_promemoria_prima: number;
          ora_promemoria_conferma: string;
          ora_promemoria_giorno_prima: string;
          ore_limite_modifica: number | null;
          passo_minuti: number;
          patrono_giorno: number | null;
          patrono_mese: number | null;
          patrono_nome: string | null;
          telefono: string | null;
          whatsapp: string | null;
        };
        ComputedFields: never;
        Insert: {
          aggiornato_il?: string;
          android_store?: string | null;
          android_versione_minima?: string | null;
          android_versione_pubblicata?: string | null;
          avvisi_per_cliente?: number;
          carta_premio_testo?: string;
          carta_sconto_percento?: number;
          carta_timbri?: number;
          citta?: string | null;
          email_al_giorno?: number;
          email_promozionali_al_giorno?: number;
          fuso_orario?: string;
          giorni_conferma?: number;
          giorni_prenotabili?: number;
          id?: boolean;
          indirizzo?: string | null;
          instagram?: string | null;
          ios_store?: string | null;
          ios_versione_minima?: string | null;
          ios_versione_pubblicata?: string | null;
          latitudine?: number | null;
          longitudine?: number | null;
          max_modifiche_giornaliere?: number;
          minuti_preavviso?: number;
          minuti_promemoria_prima?: number;
          ora_promemoria_conferma?: string;
          ora_promemoria_giorno_prima?: string;
          ore_limite_modifica?: number | null;
          passo_minuti?: number;
          patrono_giorno?: number | null;
          patrono_mese?: number | null;
          patrono_nome?: string | null;
          telefono?: string | null;
          whatsapp?: string | null;
        };
        Update: {
          aggiornato_il?: string;
          android_store?: string | null;
          android_versione_minima?: string | null;
          android_versione_pubblicata?: string | null;
          avvisi_per_cliente?: number;
          carta_premio_testo?: string;
          carta_sconto_percento?: number;
          carta_timbri?: number;
          citta?: string | null;
          email_al_giorno?: number;
          email_promozionali_al_giorno?: number;
          fuso_orario?: string;
          giorni_conferma?: number;
          giorni_prenotabili?: number;
          id?: boolean;
          indirizzo?: string | null;
          instagram?: string | null;
          ios_store?: string | null;
          ios_versione_minima?: string | null;
          ios_versione_pubblicata?: string | null;
          latitudine?: number | null;
          longitudine?: number | null;
          max_modifiche_giornaliere?: number;
          minuti_preavviso?: number;
          minuti_promemoria_prima?: number;
          ora_promemoria_conferma?: string;
          ora_promemoria_giorno_prima?: string;
          ore_limite_modifica?: number | null;
          passo_minuti?: number;
          patrono_giorno?: number | null;
          patrono_mese?: number | null;
          patrono_nome?: string | null;
          telefono?: string | null;
          whatsapp?: string | null;
        };
        Relationships: [];
      };
      lavori: {
        Row: {
          aggiornato_il: string;
          altezza: number;
          ambito: string;
          barbiere_id: string | null;
          categoria_id: string;
          consenso_da: string | null;
          consenso_il: string | null;
          copertina: string | null;
          creato_il: string;
          durata_secondi: number | null;
          file: string;
          id: string;
          larghezza: number;
          persona: string;
          richiesta: string;
          tipo: string;
          visibile: boolean;
        };
        ComputedFields: never;
        Insert: {
          aggiornato_il?: string;
          altezza: number;
          ambito?: never;
          barbiere_id?: string | null;
          categoria_id: string;
          consenso_da?: string | null;
          consenso_il?: string | null;
          copertina?: string | null;
          creato_il?: string;
          durata_secondi?: number | null;
          file: string;
          id?: string;
          larghezza: number;
          persona: string;
          richiesta: string;
          tipo?: string;
          visibile?: boolean;
        };
        Update: {
          aggiornato_il?: string;
          altezza?: number;
          ambito?: never;
          barbiere_id?: string | null;
          categoria_id?: string;
          consenso_da?: string | null;
          consenso_il?: string | null;
          copertina?: string | null;
          creato_il?: string;
          durata_secondi?: number | null;
          file?: string;
          id?: string;
          larghezza?: number;
          persona?: string;
          richiesta?: string;
          tipo?: string;
          visibile?: boolean;
        };
        Relationships: [
          {
            foreignKeyName: 'lavori_barbiere_id_fkey';
            columns: ['barbiere_id'];
            isOneToOne: false;
            referencedRelation: 'barbieri';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'lavori_categoria_fkey';
            columns: ['categoria_id', 'ambito'];
            isOneToOne: false;
            referencedRelation: 'categorie';
            referencedColumns: ['id', 'ambito'];
          },
        ];
      };
      orari_settimanali: {
        Row: {
          barbiere_id: string | null;
          fine: string;
          giorno_settimana: number;
          id: string;
          inizio: string;
          periodo_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          barbiere_id?: string | null;
          fine: string;
          giorno_settimana: number;
          id?: string;
          inizio: string;
          periodo_id?: string | null;
        };
        Update: {
          barbiere_id?: string | null;
          fine?: string;
          giorno_settimana?: number;
          id?: string;
          inizio?: string;
          periodo_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'orari_settimanali_barbiere_id_fkey';
            columns: ['barbiere_id'];
            isOneToOne: false;
            referencedRelation: 'barbieri';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'orari_settimanali_periodo_id_fkey';
            columns: ['periodo_id'];
            isOneToOne: false;
            referencedRelation: 'periodi_orario';
            referencedColumns: ['id'];
          },
        ];
      };
      periodi_orario: {
        Row: {
          barbiere_id: string | null;
          creato_il: string;
          id: string;
          nome: string;
          validita: unknown;
        };
        ComputedFields: never;
        Insert: {
          barbiere_id?: string | null;
          creato_il?: string;
          id?: string;
          nome?: string;
          validita: unknown;
        };
        Update: {
          barbiere_id?: string | null;
          creato_il?: string;
          id?: string;
          nome?: string;
          validita?: unknown;
        };
        Relationships: [
          {
            foreignKeyName: 'periodi_orario_barbiere_id_fkey';
            columns: ['barbiere_id'];
            isOneToOne: false;
            referencedRelation: 'barbieri';
            referencedColumns: ['id'];
          },
        ];
      };
      premi: {
        Row: {
          carta_id: string;
          id: string;
          modo: string | null;
          pronto_il: string;
          sconto_percento: number;
          stato: Database['public']['Enums']['stato_premio'];
          testo: string;
          timbri_spesi: number;
          usato_da: string | null;
          usato_il: string | null;
        };
        ComputedFields: never;
        Insert: {
          carta_id: string;
          id?: string;
          modo?: string | null;
          pronto_il?: string;
          sconto_percento: number;
          stato?: Database['public']['Enums']['stato_premio'];
          testo: string;
          timbri_spesi: number;
          usato_da?: string | null;
          usato_il?: string | null;
        };
        Update: {
          carta_id?: string;
          id?: string;
          modo?: string | null;
          pronto_il?: string;
          sconto_percento?: number;
          stato?: Database['public']['Enums']['stato_premio'];
          testo?: string;
          timbri_spesi?: number;
          usato_da?: string | null;
          usato_il?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'premi_carta_id_fkey';
            columns: ['carta_id'];
            isOneToOne: false;
            referencedRelation: 'carte';
            referencedColumns: ['id'];
          },
        ];
      };
      prodotti: {
        Row: {
          aggiornato_il: string;
          altezza: number;
          ambito: string;
          categoria_id: string;
          descrizione: string;
          foto: string;
          id: string;
          larghezza: number;
          nome: string;
          ordine: number;
          prezzo_centesimi: number;
          quantita: number | null;
          richiesta: string;
          unita: string;
          visibile: boolean;
        };
        ComputedFields: never;
        Insert: {
          aggiornato_il?: string;
          altezza: number;
          ambito?: never;
          categoria_id: string;
          descrizione?: string;
          foto: string;
          id?: string;
          larghezza: number;
          nome: string;
          ordine?: number;
          prezzo_centesimi: number;
          quantita?: number | null;
          richiesta: string;
          unita: string;
          visibile?: boolean;
        };
        Update: {
          aggiornato_il?: string;
          altezza?: number;
          ambito?: never;
          categoria_id?: string;
          descrizione?: string;
          foto?: string;
          id?: string;
          larghezza?: number;
          nome?: string;
          ordine?: number;
          prezzo_centesimi?: number;
          quantita?: number | null;
          richiesta?: string;
          unita?: string;
          visibile?: boolean;
        };
        Relationships: [
          {
            foreignKeyName: 'prodotti_categoria_fkey';
            columns: ['categoria_id', 'ambito'];
            isOneToOne: false;
            referencedRelation: 'categorie';
            referencedColumns: ['id', 'ambito'];
          },
        ];
      };
      profili: {
        Row: {
          aggiornato_il: string;
          avvisi_staff_fine_giornata: boolean;
          avvisi_staff_modifiche: boolean;
          avvisi_staff_prenotazioni: boolean;
          avviso_premio: boolean;
          cognome: string;
          cognome_normalizzato: string | null;
          consenso_abitudini: boolean;
          consenso_abitudini_il: string | null;
          consenso_promozioni: boolean;
          consenso_promozioni_il: string | null;
          creato_il: string;
          data_nascita: string | null;
          id: string;
          nome: string;
          nome_normalizzato: string | null;
          promemoria_giorno_prima: boolean;
          promemoria_ora_prima: boolean;
          telefono: string | null;
          telefono_cifre: string | null;
        };
        ComputedFields: never;
        Insert: {
          aggiornato_il?: string;
          avvisi_staff_fine_giornata?: boolean;
          avvisi_staff_modifiche?: boolean;
          avvisi_staff_prenotazioni?: boolean;
          avviso_premio?: boolean;
          cognome?: string;
          cognome_normalizzato?: never;
          consenso_abitudini?: boolean;
          consenso_abitudini_il?: string | null;
          consenso_promozioni?: boolean;
          consenso_promozioni_il?: string | null;
          creato_il?: string;
          data_nascita?: string | null;
          id: string;
          nome?: string;
          nome_normalizzato?: never;
          promemoria_giorno_prima?: boolean;
          promemoria_ora_prima?: boolean;
          telefono?: string | null;
          telefono_cifre?: never;
        };
        Update: {
          aggiornato_il?: string;
          avvisi_staff_fine_giornata?: boolean;
          avvisi_staff_modifiche?: boolean;
          avvisi_staff_prenotazioni?: boolean;
          avviso_premio?: boolean;
          cognome?: string;
          cognome_normalizzato?: never;
          consenso_abitudini?: boolean;
          consenso_abitudini_il?: string | null;
          consenso_promozioni?: boolean;
          consenso_promozioni_il?: string | null;
          creato_il?: string;
          data_nascita?: string | null;
          id?: string;
          nome?: string;
          nome_normalizzato?: never;
          promemoria_giorno_prima?: boolean;
          promemoria_ora_prima?: boolean;
          telefono?: string | null;
          telefono_cifre?: never;
        };
        Relationships: [];
      };
      ruoli_utente: {
        Row: {
          assegnato_il: string;
          ruolo: Database['public']['Enums']['ruolo_staff'];
          utente_id: string;
        };
        ComputedFields: never;
        Insert: {
          assegnato_il?: string;
          ruolo: Database['public']['Enums']['ruolo_staff'];
          utente_id: string;
        };
        Update: {
          assegnato_il?: string;
          ruolo?: Database['public']['Enums']['ruolo_staff'];
          utente_id?: string;
        };
        Relationships: [];
      };
      serie_appuntamenti: {
        Row: {
          barbiere_id: string;
          cliente_id: string | null;
          cliente_senza_app_id: string | null;
          creata_da: string | null;
          creata_il: string;
          dal: string;
          fermata_il: string | null;
          fino_al: string;
          giorno_settimana: number;
          id: string;
          ogni_settimane: number;
          ora: string;
          rinnova_id: string | null;
          servizio_id: string;
          sostituisce_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          barbiere_id: string;
          cliente_id?: string | null;
          cliente_senza_app_id?: string | null;
          creata_da?: string | null;
          creata_il?: string;
          dal: string;
          fermata_il?: string | null;
          fino_al: string;
          giorno_settimana: number;
          id?: string;
          ogni_settimane: number;
          ora: string;
          rinnova_id?: string | null;
          servizio_id: string;
          sostituisce_id?: string | null;
        };
        Update: {
          barbiere_id?: string;
          cliente_id?: string | null;
          cliente_senza_app_id?: string | null;
          creata_da?: string | null;
          creata_il?: string;
          dal?: string;
          fermata_il?: string | null;
          fino_al?: string;
          giorno_settimana?: number;
          id?: string;
          ogni_settimane?: number;
          ora?: string;
          rinnova_id?: string | null;
          servizio_id?: string;
          sostituisce_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'serie_appuntamenti_barbiere_id_fkey';
            columns: ['barbiere_id'];
            isOneToOne: false;
            referencedRelation: 'barbieri';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'serie_appuntamenti_cliente_id_fkey';
            columns: ['cliente_id'];
            isOneToOne: false;
            referencedRelation: 'profili';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'serie_appuntamenti_cliente_senza_app_id_fkey';
            columns: ['cliente_senza_app_id'];
            isOneToOne: false;
            referencedRelation: 'clienti_senza_app';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'serie_appuntamenti_rinnova_id_fkey';
            columns: ['rinnova_id'];
            isOneToOne: false;
            referencedRelation: 'serie_appuntamenti';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'serie_appuntamenti_servizio_id_fkey';
            columns: ['servizio_id'];
            isOneToOne: false;
            referencedRelation: 'servizi';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'serie_appuntamenti_sostituisce_id_fkey';
            columns: ['sostituisce_id'];
            isOneToOne: false;
            referencedRelation: 'serie_appuntamenti';
            referencedColumns: ['id'];
          },
        ];
      };
      servizi: {
        Row: {
          attivo: boolean;
          creato_il: string;
          descrizione: string;
          durata_minuti: number;
          id: string;
          nome: string;
          ordine: number;
          prezzo_centesimi: number;
        };
        ComputedFields: never;
        Insert: {
          attivo?: boolean;
          creato_il?: string;
          descrizione?: string;
          durata_minuti: number;
          id?: string;
          nome: string;
          ordine?: number;
          prezzo_centesimi: number;
        };
        Update: {
          attivo?: boolean;
          creato_il?: string;
          descrizione?: string;
          durata_minuti?: number;
          id?: string;
          nome?: string;
          ordine?: number;
          prezzo_centesimi?: number;
        };
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      agenda_salone: { Args: { barbieri?: string[]; dal: string; giorni?: number }; Returns: Json };
      aggiungi_staff: {
        Args: { barbiere?: string; email: string; proprietario: boolean };
        Returns: string;
      };
      annulla_appuntamento: { Args: { appuntamento_id: string }; Returns: undefined };
      annulla_avviso: { Args: { avviso: string; versione: string }; Returns: Json };
      annullati_salone: { Args: { dal: string; giorni?: number }; Returns: Json };
      anteprima_avviso: {
        Args: { a_chi: string; barbiere: string; email: boolean; settimane: number };
        Returns: Json;
      };
      anteprima_carta_fedelta: { Args: { timbri: number }; Returns: Json };
      anteprima_chiusura: {
        Args: { barbiere_id: string; fine: string; inizio: string };
        Returns: Json;
      };
      anteprima_serie: {
        Args: {
          barbiere_id: string;
          cliente_id: string;
          cliente_senza_app_id: string;
          fino_al: string;
          inizio: string;
          ogni_settimane: number;
          servizio_id: string;
          sostituisce?: string;
        };
        Returns: Json;
      };
      appuntamenti_fuori_orario: {
        Args: { dopo_id?: string; dopo_inizio?: string; giorni?: number; quanti?: number };
        Returns: {
          appuntamento_id: string;
          barbiere_id: string;
          dal_salone: boolean;
          fine: string;
          inizio: string;
        }[];
      };
      appuntamento_salone: { Args: { appuntamento_id: string }; Returns: Json };
      avvisi_telegram: { Args: Record<PropertyKey, never>; Returns: Json };
      azzera_secondo_fattore: { Args: { utente: string }; Returns: undefined };
      calendario: { Args: { g?: string }; Returns: unknown };
      cambia_calendario: {
        Args: { id: string; mostra_nome: boolean; nome: string };
        Returns: Json;
      };
      cambia_consenso: { Args: { quale: string; testo?: number; valore: boolean }; Returns: Json };
      cambia_serie: {
        Args: {
          barbiere_id: string;
          da_data: string;
          fino_al: string;
          fuori_orario_ok?: boolean;
          inizio: string;
          ogni_settimane: number;
          serie_id: string;
          servizio_id: string;
        };
        Returns: Json;
      };
      cerca_clienti: {
        Args: { limite?: number; testo: string };
        Returns: {
          cognome: string;
          id: string;
          nome: string;
          tagli: number;
          telefono_finale: string;
          tipo: string;
          ultimo_appuntamento: string;
        }[];
      };
      chiudi_e_annulla: {
        Args: { barbiere_id: string; fine: string; inizio: string; motivo?: string };
        Returns: string;
      };
      chiusure_salone: { Args: { al: string; dal: string }; Returns: Json };
      collega_avvisi_telegram: { Args: Record<PropertyKey, never>; Returns: Json };
      collega_calendario: {
        Args: { mostra_nome: boolean; nome: string; tutto: boolean };
        Returns: Json;
      };
      conferma_giornata: {
        Args: { giorno: string; non_venuti: string[]; venuti: string[] };
        Returns: Json;
      };
      conferma_registrazione: { Args: { prova?: string }; Returns: boolean };
      consegna_accesso_apple: { Args: { origine: string; valore: string }; Returns: boolean };
      contenuti_home: { Args: Record<PropertyKey, never>; Returns: Json };
      crea_serie: {
        Args: {
          barbiere_id: string;
          cliente_id: string;
          cliente_senza_app_id: string;
          fino_al: string;
          fuori_orario_ok?: boolean;
          inizio: string;
          nuovo_cliente?: Json;
          ogni_settimane: number;
          rinnova?: string;
          servizio_id: string;
        };
        Returns: Json;
      };
      disiscrivi: { Args: { gettone: string }; Returns: Json };
      elenco_clienti: {
        Args: { dopo: Json; filtro: string; quanti?: number; testo: string };
        Returns: Json;
      };
      elenco_lavori: {
        Args: { barbiere?: string; categoria?: string; dopo?: Json };
        Returns: Json;
      };
      elenco_vetrina: { Args: Record<PropertyKey, never>; Returns: Json };
      elimina_account: { Args: Record<PropertyKey, never>; Returns: string };
      elimina_cliente_senza_app: { Args: { cliente_senza_app_id: string }; Returns: undefined };
      elimina_periodo: { Args: { conferma?: boolean; periodo: string }; Returns: number };
      elimina_servizio: { Args: { servizio: string }; Returns: undefined };
      esporta_miei_dati: { Args: Record<PropertyKey, never>; Returns: Json };
      ferma_serie: { Args: { da_data?: string; serie_id: string }; Returns: number };
      festivita_proposte: { Args: { anno: number }; Returns: Json };
      fine_giornata: { Args: { giorno: string }; Returns: Json };
      giornate_da_confermare: { Args: Record<PropertyKey, never>; Returns: Json };
      mia_carta: { Args: Record<PropertyKey, never>; Returns: Json };
      miei_appuntamenti: {
        Args: Record<PropertyKey, never>;
        Returns: {
          barbiere_attivo: boolean;
          barbiere_id: string;
          barbiere_nome: string;
          fine: string;
          id: string;
          inizio: string;
          modificabile_fino: string;
          motivo_annullamento: Database['public']['Enums']['motivo_annullamento'];
          prezzo_centesimi: number;
          servizio_attivo: boolean;
          servizio_id: string;
          servizio_nome: string;
          sostituisce_id: string;
          stato: Database['public']['Enums']['stato_appuntamento'];
        }[];
      };
      miei_avvisi: { Args: Record<PropertyKey, never>; Returns: Json };
      miei_calendari: { Args: Record<PropertyKey, never>; Returns: Json };
      mio_codice_premio: { Args: Record<PropertyKey, never>; Returns: Json };
      mio_ruolo: {
        Args: Record<PropertyKey, never>;
        Returns: {
          barbiere_id: string;
          manca_secondo_fattore: boolean;
          proprietario: boolean;
        }[];
      };
      numeri_salone: { Args: { giorno?: string; periodo: string }; Returns: Json };
      orari_liberi: {
        Args: {
          barbiere?: string;
          dal?: string;
          giorni?: number;
          ignora?: string;
          servizio: string;
        };
        Returns: {
          barbiere_id: string;
          fine: string;
          inizio: string;
        }[];
      };
      orari_liberi_salone: {
        Args: { barbiere: string; giorno: string; ignora?: string; servizio: string };
        Returns: {
          barbiere_id: string;
          fine: string;
          inizio: string;
          lascia_buco: boolean;
        }[];
      };
      orari_salone: {
        Args: { dal?: string; giorni?: number };
        Returns: {
          fine: string;
          giorno: string;
          giorno_settimana: number;
          inizio: string;
        }[];
      };
      ordina_categorie: { Args: { ambito: string; ids: string[] }; Returns: undefined };
      ordina_prodotti: { Args: { ids: string[] }; Returns: undefined };
      primi_posti_liberi: {
        Args: { barbiere?: string; ignora?: string; servizio: string };
        Returns: {
          barbiere_id: string;
          fine: string;
          inizio: string;
        }[];
      };
      registra_dispositivo: {
        Args: {
          piattaforma: Database['public']['Enums']['piattaforma_dispositivo'];
          token: string;
        };
        Returns: undefined;
      };
      registra_errore: {
        Args: {
          codice: Database['public']['Enums']['codice_errore_app'];
          schermata: Database['public']['Enums']['schermata_app'];
          sistema: string;
          versione: string;
        };
        Returns: boolean;
      };
      riapri_chiusura: { Args: { chiusura_id: string }; Returns: string };
      riepilogo_chiusura: { Args: { chiusura_id: string }; Returns: Json };
      rigenera_calendario: { Args: { id: string }; Returns: Json };
      riordina_barbieri: { Args: { barbieri: string[] }; Returns: undefined };
      riordina_servizi: { Args: { servizi: string[] }; Returns: undefined };
      ripeti_periodo: { Args: { conferma?: boolean; periodo: string }; Returns: Json };
      salone_annulla_appuntamento: {
        Args: { appuntamento_id: string; versione: string };
        Returns: undefined;
      };
      salone_avvisi: { Args: Record<PropertyKey, never>; Returns: Json };
      salone_carta_senza_app: { Args: { cliente: string; con_carta: boolean }; Returns: Json };
      salone_categorie: { Args: Record<PropertyKey, never>; Returns: Json };
      salone_collega_cliente: { Args: { cliente: string; scheda: string }; Returns: Json };
      salone_correggi_presenza: {
        Args: { appuntamento_id: string; venuto: boolean; versione: string };
        Returns: Json;
      };
      salone_lavori: { Args: { dopo?: Json }; Returns: Json };
      salone_leggi_codice: { Args: { codice: string }; Returns: Json };
      salone_modifica_appuntamento: {
        Args: {
          appuntamento_id: string;
          barbiere_id: string;
          fuori_orario_ok: boolean;
          inizio: string;
          servizio_id: string;
          versione: string;
        };
        Returns: undefined;
      };
      salone_muovi_timbri: {
        Args: { cliente: string; quanti: number; richiesta: string };
        Returns: Json;
      };
      salone_nuovo_appuntamento: {
        Args: {
          barbiere_id: string;
          cliente_id: string;
          cliente_senza_app_id: string;
          fuori_orario_ok?: boolean;
          inizio: string;
          nuovo_cliente: Json;
          servizio_id: string;
        };
        Returns: string;
      };
      salone_rimetti_premio: { Args: { premio_id: string }; Returns: undefined };
      salone_segna_mancato: {
        Args: { appuntamento_id: string; mancato: boolean };
        Returns: undefined;
      };
      salone_usa_codice: { Args: { codice: string }; Returns: Json };
      salone_usa_premio: { Args: { premio_id: string }; Returns: Json };
      salone_vetrina: { Args: Record<PropertyKey, never>; Returns: Json };
      salva_avviso: {
        Args: {
          a_chi: string;
          avviso: string;
          azione: string;
          barbiere: string;
          email: boolean;
          invia_il: string;
          richiesta?: string;
          settimane: number;
          testo: string;
          titolo: string;
          versione?: string;
        };
        Returns: Json;
      };
      salva_avviso_automatico: {
        Args: {
          attivo: boolean;
          azione: string;
          email: boolean;
          ora: string;
          sconto_giorni: number;
          sconto_percento: number;
          settimane: number;
          testo: string;
          tipo: string;
          titolo: string;
          versione: string;
        };
        Returns: Json;
      };
      salva_carta_fedelta: {
        Args: {
          giorni_conferma: number;
          ora_promemoria: string;
          premio_testo: string;
          sconto_percento: number;
          timbri: number;
          versione: string;
        };
        Returns: Json;
      };
      salva_categoria: {
        Args: {
          ambito: string;
          attiva: boolean;
          categoria: string;
          nome: string;
          versione?: string;
        };
        Returns: Json;
      };
      salva_lavoro: {
        Args: {
          altezza: number;
          barbiere: string;
          categoria: string;
          file: string;
          larghezza: number;
          lavoro: string;
          persona: string;
          richiesta?: string;
          versione?: string;
          visibile: boolean;
        };
        Returns: Json;
      };
      salva_orario: {
        Args: { barbiere: string; conferma?: boolean; fasce: Json; periodo: string };
        Returns: number;
      };
      salva_periodo: {
        Args: {
          al: string;
          barbiere: string;
          conferma?: boolean;
          dal: string;
          fasce: Json;
          nome: string;
          periodo: string;
        };
        Returns: Json;
      };
      salva_prodotto: {
        Args: {
          altezza: number;
          categoria: string;
          descrizione: string;
          foto: string;
          larghezza: number;
          nome: string;
          prezzo_centesimi: number;
          prodotto: string;
          quantita: number;
          richiesta?: string;
          unita: string;
          versione?: string;
          visibile: boolean;
        };
        Returns: Json;
      };
      salva_servizi_barbiere: {
        Args: { barbiere: string; conferma?: boolean; servizi: Json };
        Returns: number;
      };
      salva_servizio: {
        Args: {
          attivo: boolean;
          barbieri: Json;
          conferma?: boolean;
          descrizione: string;
          durata_minuti: number;
          nome: string;
          prezzo_centesimi: number;
          servizio: string;
        };
        Returns: string;
      };
      scheda_cliente: { Args: { cliente: string }; Returns: Json };
      scollega_avvisi_telegram: { Args: Record<PropertyKey, never>; Returns: undefined };
      scollega_calendario: { Args: { id: string }; Returns: undefined };
      segna_avvisi_letti: { Args: { ids: string[] }; Returns: undefined };
      sposta_appuntamento: {
        Args: { appuntamento_id: string; nuovo_barbiere?: string; nuovo_inizio: string };
        Returns: string;
      };
      staff: {
        Args: Record<PropertyKey, never>;
        Returns: {
          barbiere: string;
          barbiere_id: string;
          cognome: string;
          email: string;
          nome: string;
          proprietario: boolean;
          secondo_fattore_dal: string;
          utente_id: string;
        }[];
      };
      storico_cliente: {
        Args: { cliente: string; prima_di?: string; quanti?: number };
        Returns: Json;
      };
      tieni_fuori_orario: { Args: { appuntamento_id: string }; Returns: undefined };
      togli_categoria: { Args: { categoria: string }; Returns: undefined };
      togli_lavoro: { Args: { lavoro: string }; Returns: Json };
      togli_prodotto: { Args: { prodotto: string }; Returns: Json };
      togli_staff: { Args: { utente: string }; Returns: undefined };
    };
    Enums: {
      codice_errore_app:
        | 'rete'
        | 'tempo_scaduto'
        | 'server'
        | 'risposta_illeggibile'
        | 'permesso_negato'
        | 'rifiuto_inatteso'
        | 'troppe_richieste'
        | 'accesso'
        | 'sessione'
        | 'avvio'
        | 'schermata_rotta'
        | 'codice'
        | 'archivio'
        | 'foto'
        | 'fotocamera'
        | 'calendario'
        | 'notifiche'
        | 'scarico_dati'
        | 'collegamento'
        | 'aggiornamento'
        | 'sconosciuto';
      motivo_annullamento:
        'disdetta_cliente' | 'spostato' | 'salone' | 'account_eliminato' | 'chiusura' | 'serie';
      piattaforma_dispositivo: 'ios' | 'android';
      ruolo_staff: 'proprietario' | 'barbiere';
      schermata_app:
        | 'altra'
        | '/'
        | '/accesso'
        | '/accesso/codice'
        | '/accesso/email'
        | '/accesso/password'
        | '/accesso/registrazione'
        | '/agenda'
        | '/agenda/[id]'
        | '/agenda/fine-giornata'
        | '/agenda/nuovo'
        | '/appuntamenti'
        | '/appuntamenti/[id]'
        | '/appuntamenti/sposta'
        | '/appuntamenti/spostato'
        | '/avvisi'
        | '/avvisi/[id]'
        | '/avvisi/nuovo'
        | '/avvisi/pronti/[tipo]'
        | '/carta'
        | '/clienti'
        | '/clienti/[id]'
        | '/clienti/collega'
        | '/clienti/leggi-qr'
        | '/clienti/prenota'
        | '/disiscrizione'
        | '/i-tuoi-avvisi'
        | '/i-tuoi-avvisi/[id]'
        | '/i-tuoi-avvisi/scelte'
        | '/informativa'
        | '/lavori'
        | '/lavori/[id]'
        | '/notifiche'
        | '/prenota'
        | '/prenota/confermato'
        | '/prenota/orario'
        | '/profilo'
        | '/profilo/dati'
        | '/profilo/notifiche'
        | '/salone'
        | '/salone/accessi'
        | '/salone/account'
        | '/salone/avvisi'
        | '/salone/barbieri'
        | '/salone/barbieri/[id]'
        | '/salone/barbieri/nuovo'
        | '/salone/calendari'
        | '/salone/carta'
        | '/salone/chiusure'
        | '/salone/chiusure/[id]'
        | '/salone/chiusure/nuova'
        | '/salone/contatti'
        | '/salone/foto'
        | '/salone/foto/[id]'
        | '/salone/foto/nuova'
        | '/salone/foto/tipi'
        | '/salone/numeri'
        | '/salone/orari'
        | '/salone/orari/periodo'
        | '/salone/orari/settimana'
        | '/salone/persona'
        | '/salone/regole'
        | '/salone/servizi'
        | '/salone/servizi/[id]'
        | '/salone/servizi/nuovo'
        | '/salone/vetrina'
        | '/salone/vetrina/[id]'
        | '/salone/vetrina/nuovo'
        | '/salone/vetrina/ordine'
        | '/salone/vetrina/reparti'
        | '/termini'
        | '/vetrina'
        | '/accesso/verifica'
        | '/salone/codice'
        | '/salone/codice/nuovo';
      stato_appuntamento: 'prenotato' | 'annullato' | 'svolto' | 'mancato';
      stato_avviso: 'programmato' | 'in_invio' | 'inviato' | 'annullato' | 'non_inviato';
      stato_premio: 'pronto' | 'usato' | 'tolto';
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, 'public'>];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    ? (DefaultSchema['Tables'] & DefaultSchema['Views'])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema['Enums'] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums']
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums'][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema['Enums']
    ? DefaultSchema['Enums'][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    keyof DefaultSchema['CompositeTypes'] | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes']
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes'][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema['CompositeTypes']
    ? DefaultSchema['CompositeTypes'][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {
      codice_errore_app: [
        'rete',
        'tempo_scaduto',
        'server',
        'risposta_illeggibile',
        'permesso_negato',
        'rifiuto_inatteso',
        'troppe_richieste',
        'accesso',
        'sessione',
        'avvio',
        'schermata_rotta',
        'codice',
        'archivio',
        'foto',
        'fotocamera',
        'calendario',
        'notifiche',
        'scarico_dati',
        'collegamento',
        'aggiornamento',
        'sconosciuto',
      ],
      motivo_annullamento: [
        'disdetta_cliente',
        'spostato',
        'salone',
        'account_eliminato',
        'chiusura',
        'serie',
      ],
      piattaforma_dispositivo: ['ios', 'android'],
      ruolo_staff: ['proprietario', 'barbiere'],
      schermata_app: [
        'altra',
        '/',
        '/accesso',
        '/accesso/codice',
        '/accesso/email',
        '/accesso/password',
        '/accesso/registrazione',
        '/agenda',
        '/agenda/[id]',
        '/agenda/fine-giornata',
        '/agenda/nuovo',
        '/appuntamenti',
        '/appuntamenti/[id]',
        '/appuntamenti/sposta',
        '/appuntamenti/spostato',
        '/avvisi',
        '/avvisi/[id]',
        '/avvisi/nuovo',
        '/avvisi/pronti/[tipo]',
        '/carta',
        '/clienti',
        '/clienti/[id]',
        '/clienti/collega',
        '/clienti/leggi-qr',
        '/clienti/prenota',
        '/disiscrizione',
        '/i-tuoi-avvisi',
        '/i-tuoi-avvisi/[id]',
        '/i-tuoi-avvisi/scelte',
        '/informativa',
        '/lavori',
        '/lavori/[id]',
        '/notifiche',
        '/prenota',
        '/prenota/confermato',
        '/prenota/orario',
        '/profilo',
        '/profilo/dati',
        '/profilo/notifiche',
        '/salone',
        '/salone/accessi',
        '/salone/account',
        '/salone/avvisi',
        '/salone/barbieri',
        '/salone/barbieri/[id]',
        '/salone/barbieri/nuovo',
        '/salone/calendari',
        '/salone/carta',
        '/salone/chiusure',
        '/salone/chiusure/[id]',
        '/salone/chiusure/nuova',
        '/salone/contatti',
        '/salone/foto',
        '/salone/foto/[id]',
        '/salone/foto/nuova',
        '/salone/foto/tipi',
        '/salone/numeri',
        '/salone/orari',
        '/salone/orari/periodo',
        '/salone/orari/settimana',
        '/salone/persona',
        '/salone/regole',
        '/salone/servizi',
        '/salone/servizi/[id]',
        '/salone/servizi/nuovo',
        '/salone/vetrina',
        '/salone/vetrina/[id]',
        '/salone/vetrina/nuovo',
        '/salone/vetrina/ordine',
        '/salone/vetrina/reparti',
        '/termini',
        '/vetrina',
        '/accesso/verifica',
        '/salone/codice',
        '/salone/codice/nuovo',
      ],
      stato_appuntamento: ['prenotato', 'annullato', 'svolto', 'mancato'],
      stato_avviso: ['programmato', 'in_invio', 'inviato', 'annullato', 'non_inviato'],
      stato_premio: ['pronto', 'usato', 'tolto'],
    },
  },
} as const;
