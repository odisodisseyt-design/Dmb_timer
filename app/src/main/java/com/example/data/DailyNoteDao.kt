package com.example.data

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import kotlinx.coroutines.flow.Flow

@Dao
interface DailyNoteDao {
    @Query("SELECT * FROM daily_notes ORDER BY dayMillis ASC")
    fun observeAll(): Flow<List<DailyNoteEntity>>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsert(note: DailyNoteEntity)

    @Query("DELETE FROM daily_notes WHERE dayMillis = :dayMillis")
    suspend fun deleteByDay(dayMillis: Long)

    @Query("DELETE FROM daily_notes")
    suspend fun deleteAll()
}
