
export interface Room {
  room_id: string;
  room_code: string;
}

export type RoomStatus = "waiting" | "playing" | "closed";
