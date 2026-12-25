package com.example.data

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import androidx.room.Update
import kotlinx.coroutines.flow.Flow

@Dao
interface ComradeDao {
    @Query("SELECT * FROM comrades ORDER BY endDateMillis ASC, name ASC")
    fun observeAll(): Flow<List<ComradeEntity>>

    @Query("SELECT * FROM comrades WHERE id = :id LIMIT 1")
    suspend fun getById(id: Long): ComradeEntity?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insert(comrade: ComradeEntity): Long

    @Update
    suspend fun update(comrade: ComradeEntity)

    @Query("DELETE FROM comrades WHERE id = :id")
    suspend fun deleteById(id: Long)

    @Query("DELETE FROM comrades")
    suspend fun deleteAll()
}
