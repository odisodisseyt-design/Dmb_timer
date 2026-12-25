package com.example.data

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import androidx.room.Update
import kotlinx.coroutines.flow.Flow

@Dao
interface DmbEventDao {
    @Query("SELECT * FROM dmb_events ORDER BY dateMillis ASC")
    fun observeAll(): Flow<List<DmbEventEntity>>

    @Query("SELECT * FROM dmb_events WHERE id = :id LIMIT 1")
    suspend fun getById(id: Long): DmbEventEntity?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insert(event: DmbEventEntity): Long

    @Update
    suspend fun update(event: DmbEventEntity)

    @Query("DELETE FROM dmb_events WHERE id = :id")
    suspend fun deleteById(id: Long)

    @Query("DELETE FROM dmb_events")
    suspend fun deleteAll()
}
