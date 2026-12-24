
export const createCalendarEvent = async (event: {
    title: string;
    description: string;
    location: string;
    startTime?: string; // ISO string (timed events)
    endTime?: string; // ISO string (timed events)
    isAllDay?: boolean;
    startDate?: string; // YYYY-MM-DD (all-day events)
    endDate?: string; // YYYY-MM-DD inclusive (all-day events)
    reminders?: { useDefault: boolean; overrides?: { method: 'email' | 'popup', minutes: number }[] };
}, providerToken: string) => {
    console.log('Creating calendar event with token:', providerToken ? 'Token exists' : 'Token missing');

    let start: Record<string, string>;
    let end: Record<string, string>;
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;

    if (event.isAllDay && event.startDate) {
        const endDateStr = event.endDate || event.startDate;
        const [ey, em, ed] = endDateStr.split('-').map(Number);
        const exclusiveEnd = new Date(ey, em - 1, ed + 1);
        const exclusiveEndStr = `${exclusiveEnd.getFullYear()}-${String(exclusiveEnd.getMonth() + 1).padStart(2, '0')}-${String(exclusiveEnd.getDate()).padStart(2, '0')}`;
        start = { date: event.startDate };
        end = { date: exclusiveEndStr };
    } else {
        start = { dateTime: event.startTime || '', timeZone: tz };
        end = { dateTime: event.endTime || '', timeZone: tz };
    }

    const eventData = {
        summary: event.title,
        location: event.location,
        description: event.description,
        start,
        end,
        reminders: event.reminders || {
            useDefault: false,
            overrides: event.isAllDay
                ? [
                    { method: 'popup', minutes: 60 * 9 }, // 9 hours before midnight (3 PM day before)
                    { method: 'email', minutes: 60 * 24 } // 24 hours before (Email)
                ]
                : [
                    { method: 'popup', minutes: 10 }, // 10 min before (Popup)
                    { method: 'popup', minutes: 30 }, // 30 min before (Popup)
                    { method: 'email', minutes: 60 * 24 } // 24 hours before (Email)
                ]
        }
    };

    try {
        const response = await fetch('https://www.googleapis.com/calendar/v3/calendars/primary/events', {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${providerToken}`,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify(eventData),
        });

        const data = await response.json();

        if (!response.ok) {
            console.error('Calendar API Error:', data);
            throw new Error(data.error?.message || 'Failed to create calendar event');
        }

        return data.id; // Return the Google Event ID
    } catch (error) {
        console.error('Error in createCalendarEvent:', error);
        throw error;
    }
};

export const deleteCalendarEvent = async (eventId: string, providerToken: string) => {
    console.log('Deleting calendar event:', eventId);
    try {
        const response = await fetch(`https://www.googleapis.com/calendar/v3/calendars/primary/events/${eventId}`, {
            method: 'DELETE',
            headers: {
                'Authorization': `Bearer ${providerToken}`,
            },
        });

        if (!response.ok) {
            // If 410 (Gone) or 404 (Not Found), it's effectively deleted.
            if (response.status === 410 || response.status === 404) {
                console.warn('Event already deleted from Google Calendar.');
                return true;
            }

            const data = await response.json();
            console.error('Calendar Delete Error:', data);
            throw new Error(data.error?.message || 'Failed to delete calendar event');
        }

        return true;
    } catch (error) {
        console.error('Error in deleteCalendarEvent:', error);
        throw error; // Propagate error to caller
    }
};

export const updateCalendarEvent = async (eventId: string, updates: any, providerToken: string) => {
    console.log('Updating calendar event:', eventId, updates);
    try {
        const response = await fetch(`https://www.googleapis.com/calendar/v3/calendars/primary/events/${eventId}`, {
            method: 'PATCH',
            headers: {
                'Authorization': `Bearer ${providerToken}`,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify(updates),
        });

        const data = await response.json();

        if (!response.ok) {
            console.error('Calendar Update Error:', data);
            throw new Error(data.error?.message || 'Failed to update calendar event');
        }

        return data;
    } catch (error) {
        console.error('Error in updateCalendarEvent:', error);
        throw error;
    }
};

export const listCalendarEvents = async (providerToken: string, timeMin: string, timeMax: string) => {
    try {
        const params = new URLSearchParams({
            timeMin,
            timeMax,
            singleEvents: 'true',
            orderBy: 'startTime',
            maxResults: '2500' // Fetch a large batch
        });

        const response = await fetch(`https://www.googleapis.com/calendar/v3/calendars/primary/events?${params.toString()}`, {
            headers: {
                'Authorization': `Bearer ${providerToken}`,
            },
        });

        const data = await response.json();

        if (!response.ok) {
            console.error('Calendar List Error:', data);
            return null;
        }

        return data.items || [];
    } catch (error) {
        console.error('Error in listCalendarEvents:', error);
        return null;
    }
};

export interface GoogleCalendarInfo {
    id: string;
    summary: string;
    primary?: boolean;
    backgroundColor?: string;
    accessRole?: string;
}

export const SYNCED_CALENDARS_KEY = 'eventsync_synced_calendars';

export const getEnabledCalendarIds = (): string[] => {
    try {
        const raw = localStorage.getItem(SYNCED_CALENDARS_KEY);
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed : [];
    } catch {
        return [];
    }
};

export const setEnabledCalendarIds = (ids: string[]) => {
    try {
        localStorage.setItem(SYNCED_CALENDARS_KEY, JSON.stringify(ids));
        window.dispatchEvent(new CustomEvent('eventsync:calendars-updated', { detail: ids }));
    } catch {
        // ignore storage errors
    }
};

export const listUserCalendars = async (providerToken: string): Promise<GoogleCalendarInfo[] | null> => {
    try {
        const response = await fetch('https://www.googleapis.com/calendar/v3/users/me/calendarList?minAccessRole=reader', {
            headers: {
                'Authorization': `Bearer ${providerToken}`,
            },
        });
        const data = await response.json();
        if (!response.ok) {
            console.error('CalendarList API Error:', data);
            return null;
        }
        return (data.items || []).map((c: any) => ({
            id: c.id,
            summary: c.summaryOverride || c.summary || 'Calendar',
            primary: Boolean(c.primary),
            backgroundColor: c.backgroundColor || '#2563EB',
            accessRole: c.accessRole,
        }));
    } catch (error) {
        console.error('Error in listUserCalendars:', error);
        return null;
    }
};

export const listEventsForCalendar = async (
    calendarId: string,
    providerToken: string,
    timeMin: string,
    timeMax: string
) => {
    try {
        const params = new URLSearchParams({
            timeMin,
            timeMax,
            singleEvents: 'true',
            orderBy: 'startTime',
            maxResults: '250',
        });
        const encodedId = encodeURIComponent(calendarId);
        const response = await fetch(
            `https://www.googleapis.com/calendar/v3/calendars/${encodedId}/events?${params.toString()}`,
            {
                headers: {
                    'Authorization': `Bearer ${providerToken}`,
                },
            }
        );
        const data = await response.json();
        if (!response.ok) {
            console.error(`Calendar (${calendarId}) List Error:`, data);
            return null;
        }
        return data.items || [];
    } catch (error) {
        console.error(`Error in listEventsForCalendar (${calendarId}):`, error);
        return null;
    }
};
